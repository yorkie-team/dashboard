/*
 * Copyright 2026 The Yorkie Authors. All rights reserved.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import { ChangeDigest, ChangeDigestPage, RPCError } from 'api';

vi.mock('api', async (importOriginal) => {
  const original = await importOriginal<typeof import('api')>();
  return { ...original, listChangeDigests: vi.fn() };
});

import { listChangeDigests } from 'api';
import documentsReducer, { ChangesQuery, CHANGES_PAGE_SIZE, listChangesAsync, resetChanges } from './documentsSlice';

const mockList = vi.mocked(listChangeDigests);

function digest(serverSeq: number): ChangeDigest {
  return {
    serverSeq,
    clientSeq: serverSeq,
    lamport: serverSeq,
    actorId: '00',
    clientKey: 'alice',
    system: false,
    compactedBase: false,
    message: '',
    createdAt: 0,
    operationCounts: { edit: 1 },
  };
}

// page builds a response as the server sends it: digests sorted by server_seq
// ascending in both directions, so a backward page's next_seq is its lowest
// seq.
function page(seqs: Array<number>, nextSeq: number, epoch = 3): ChangeDigestPage {
  return { digests: seqs.map(digest), history: { epoch, lastSeq: 10 }, nextSeq };
}

function createStore() {
  return configureStore({
    reducer: { documents: documentsReducer },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({ serializableCheck: { ignoredActionPaths: ['payload.error'] } }),
  });
}

const latest: ChangesQuery = { documentKey: 'doc', clientKeys: ['alice'], isForward: false, previousSeq: 0 };

describe('listChangesAsync', () => {
  beforeEach(() => {
    mockList.mockReset();
  });

  it('pages backward from the latest with next_seq and the first epoch', async () => {
    const store = createStore();
    mockList.mockResolvedValueOnce(page([9, 10], 9));
    await store.dispatch(listChangesAsync({ query: latest }));

    expect(mockList).toHaveBeenLastCalledWith('doc', {
      previousSeq: 0,
      pageSize: CHANGES_PAGE_SIZE,
      isForward: false,
      clientKeys: ['alice'],
      expectedEpoch: undefined,
    });
    let changes = store.getState().documents.changes;
    expect(changes.epoch).toEqual(3);
    expect(changes.hasMore).toEqual(true);

    expect(changes.list.map((c) => c.serverSeq)).toEqual([10, 9]);

    mockList.mockResolvedValueOnce(page([4, 5], 0));
    await store.dispatch(listChangesAsync({ query: latest, append: true }));

    expect(mockList).toHaveBeenLastCalledWith('doc', {
      previousSeq: 9,
      pageSize: CHANGES_PAGE_SIZE,
      isForward: false,
      clientKeys: ['alice'],
      expectedEpoch: 3,
    });
    changes = store.getState().documents.changes;
    expect(changes.list.map((c) => c.serverSeq)).toEqual([10, 9, 5, 4]);
    expect(changes.hasMore).toEqual(false);
  });

  it('starts forward from a revision anchor with its epoch', async () => {
    const store = createStore();
    const anchored: ChangesQuery = { ...latest, isForward: true, previousSeq: 4, epoch: 0 };
    mockList.mockResolvedValueOnce(page([5, 6], 6, 0));
    await store.dispatch(listChangesAsync({ query: anchored }));

    expect(mockList).toHaveBeenLastCalledWith('doc', expect.objectContaining({ previousSeq: 4, expectedEpoch: 0 }));
    mockList.mockResolvedValueOnce(page([7], 0, 0));
    await store.dispatch(listChangesAsync({ query: anchored, append: true }));
    expect(mockList).toHaveBeenLastCalledWith(
      'doc',
      expect.objectContaining({ previousSeq: 6, isForward: true, expectedEpoch: 0 }),
    );
    expect(store.getState().documents.changes.list.map((c) => c.serverSeq)).toEqual([5, 6, 7]);
  });

  it('marks the list compacted on ErrHistoryCompacted and keeps loaded rows', async () => {
    const store = createStore();
    mockList.mockResolvedValueOnce(page([9, 10], 9));
    await store.dispatch(listChangesAsync({ query: latest }));

    mockList.mockRejectedValueOnce(new RPCError('9', 'history compacted', undefined, 'ErrHistoryCompacted'));
    const action = await store.dispatch(listChangesAsync({ query: latest, append: true }));

    expect(listChangesAsync.rejected.match(action) && action.meta.isHandledError).toEqual(true);
    const changes = store.getState().documents.changes;
    expect(changes.compacted).toEqual(true);
    expect(changes.hasMore).toEqual(false);
    expect(changes.isLoadingMore).toEqual(false);
    expect(changes.list.map((c) => c.serverSeq)).toEqual([10, 9]);

    mockList.mockResolvedValueOnce(page([12], 0, 4));
    await store.dispatch(listChangesAsync({ query: latest }));
    expect(store.getState().documents.changes).toMatchObject({ compacted: false, epoch: 4 });

    store.dispatch(resetChanges());
    expect(store.getState().documents.changes.list).toEqual([]);
  });

  it('drops a page of an older list after the same query is refetched', async () => {
    const store = createStore();
    mockList.mockResolvedValueOnce(page([9, 10], 9));
    await store.dispatch(listChangesAsync({ query: latest }));

    // Load more is still in flight when the same filter is submitted again.
    let resolveOld!: (p: ChangeDigestPage) => void;
    mockList.mockReturnValueOnce(new Promise((resolve) => (resolveOld = resolve)));
    const oldAppend = store.dispatch(listChangesAsync({ query: latest, append: true }));
    mockList.mockResolvedValueOnce(page([10, 11], 10));
    await store.dispatch(listChangesAsync({ query: { ...latest, clientKeys: ['alice'] } }));

    resolveOld(page([7, 8], 7));
    await oldAppend;
    let changes = store.getState().documents.changes;
    expect(changes.list.map((c) => c.serverSeq)).toEqual([11, 10]);
    expect(changes.nextSeq).toEqual(10);
    expect(changes.isLoadingMore).toEqual(false);

    // A stale failure is dropped too, without reaching the error modal.
    let rejectOld!: (err: Error) => void;
    mockList.mockReturnValueOnce(new Promise((_, reject) => (rejectOld = reject)));
    const failingAppend = store.dispatch(listChangesAsync({ query: latest, append: true }));
    mockList.mockResolvedValueOnce(page([11], 0));
    await store.dispatch(listChangesAsync({ query: latest }));
    rejectOld(new RPCError('14', 'unavailable'));
    const action = await failingAppend;

    expect(listChangesAsync.rejected.match(action) && action.meta.isHandledError).toEqual(true);
    changes = store.getState().documents.changes;
    expect(changes.status).toEqual('idle');
    expect(changes.list.map((c) => c.serverSeq)).toEqual([11]);
  });

  it.each([
    ['ErrTooManyChangeFilters', 'Too many client keys. Filter by at most 100 keys.'],
    ['ErrTooManyActorsToResolve', 'Too many clients have edited this document to filter by key.'],
  ])('shows %s inline', async (code, message) => {
    const store = createStore();
    mockList.mockRejectedValueOnce(new RPCError('9', 'rejected', undefined, code));
    const action = await store.dispatch(listChangesAsync({ query: latest }));

    expect(listChangesAsync.rejected.match(action) && action.meta.isHandledError).toEqual(true);
    expect(store.getState().documents.changes).toMatchObject({ status: 'failed', errorMessage: message });

    mockList.mockResolvedValueOnce(page([1], 0));
    await store.dispatch(listChangesAsync({ query: { ...latest, clientKeys: [] } }));
    expect(store.getState().documents.changes.errorMessage).toBeNull();
  });
});
