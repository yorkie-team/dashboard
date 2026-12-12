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

import { describe, it, expect } from 'vitest';
import { RevisionSummary } from 'api';
import reducer, { getRevisionAsync, listRevisionsAsync } from './documentsSlice';

const makeRevisions = (count: number): Array<RevisionSummary> =>
  Array.from({ length: count }, (_, i) => ({
    id: `${i}`,
    label: '',
    description: '',
    snapshot: '',
    createdAt: 0,
    serverSeq: 0,
    epoch: 0,
  }));

const fulfilled = (revisions: Array<RevisionSummary>, totalCount: number, pageSize: number, append = false) =>
  listRevisionsAsync.fulfilled({ revisions, totalCount, append }, 'req', {
    projectName: 'p',
    documentKey: 'd',
    pageSize,
    offset: 0,
    isForward: false,
    append,
  });

describe('Revisions paging', () => {
  it('keeps older revisions reachable when the server reports the page length as total', () => {
    const state = reducer(undefined, fulfilled(makeRevisions(100), 100, 100));
    expect(state.revisions.hasMore).toEqual(true);
    expect(state.revisions.offset).toEqual(100);
  });

  it('stops after a short page', () => {
    let state = reducer(undefined, fulfilled(makeRevisions(100), 100, 100));
    state = reducer(state, fulfilled(makeRevisions(30), 30, 100, true));
    expect(state.revisions.list.length).toEqual(130);
    expect(state.revisions.hasMore).toEqual(false);
    expect(state.revisions.totalCount).toEqual(130);
  });

  it('uses a real total when the server reports one', () => {
    const state = reducer(undefined, fulfilled(makeRevisions(20), 130, 100));
    expect(state.revisions.hasMore).toEqual(true);
    expect(state.revisions.totalCount).toEqual(130);
  });
});

describe('Selected revision', () => {
  const arg = (revisionId: string) => ({ projectName: 'p', documentKey: 'd', revisionId });
  const revision = (id: string): RevisionSummary => ({ ...makeRevisions(1)[0], id });

  it('keeps only the latest request when responses arrive out of order', () => {
    let state = reducer(undefined, getRevisionAsync.pending('req-a', arg('a')));
    state = reducer(state, getRevisionAsync.pending('req-b', arg('b')));
    state = reducer(state, getRevisionAsync.fulfilled(revision('b'), 'req-b', arg('b')));
    state = reducer(state, getRevisionAsync.fulfilled(revision('a'), 'req-a', arg('a')));
    expect(state.revisions.selectedRevision?.id).toEqual('b');
    expect(state.revisions.status).toEqual('idle');
  });

  it('ignores the failure of a request that was superseded', () => {
    let state = reducer(undefined, getRevisionAsync.pending('req-a', arg('a')));
    state = reducer(state, getRevisionAsync.pending('req-b', arg('b')));
    state = reducer(state, getRevisionAsync.rejected(new Error('boom'), 'req-a', arg('a')));
    expect(state.revisions.status).toEqual('loading');
    state = reducer(state, getRevisionAsync.fulfilled(revision('b'), 'req-b', arg('b')));
    expect(state.revisions.selectedRevision?.id).toEqual('b');
  });
});
