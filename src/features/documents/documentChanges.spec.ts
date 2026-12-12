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
    mockList.mockResolvedValueOnce(page([10, 9], 9));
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

    mockList.mockResolvedValueOnce(page([5], 0));
    await store.dispatch(listChangesAsync({ query: latest, append: true }));

    expect(mockList).toHaveBeenLastCalledWith('doc', {
      previousSeq: 9,
      pageSize: CHANGES_PAGE_SIZE,
      isForward: false,
      clientKeys: ['alice'],
      expectedEpoch: 3,
    });
    changes = store.getState().documents.changes;
    expect(changes.list.map((c) => c.serverSeq)).toEqual([10, 9, 5]);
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
  });

  it('marks the list compacted on ErrHistoryCompacted and keeps loaded rows', async () => {
    const store = createStore();
    mockList.mockResolvedValueOnce(page([10, 9], 9));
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

    // A late page of a replaced query does not leak into the new list.
    mockList.mockResolvedValueOnce(page([1], 0, 4));
    await store.dispatch(listChangesAsync({ query: { ...latest, clientKeys: ['bob'] }, append: true }));
    expect(store.getState().documents.changes.list.map((c) => c.serverSeq)).toEqual([12]);

    store.dispatch(resetChanges());
    expect(store.getState().documents.changes.list).toEqual([]);
  });
});
