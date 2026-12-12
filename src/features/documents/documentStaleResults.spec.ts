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
import { DocumentSummary } from 'api';
import reducer, { getDocumentAsync, listDocumentsAsync, searchDocumentsAsync } from './documentsSlice';

const makeDocument = (key: string): DocumentSummary => ({
  id: key,
  key,
  root: '{}',
  attachedClients: 0,
  createdAt: 0,
  accessedAt: 0,
  updatedAt: 0,
  schemaKey: '',
});

describe('Document detail', () => {
  it('ignores a document that arrives after a newer request', () => {
    let state = reducer(undefined, getDocumentAsync.pending('a', { documentKey: 'a' }));
    state = reducer(state, getDocumentAsync.pending('b', { documentKey: 'b' }));
    state = reducer(state, getDocumentAsync.fulfilled(makeDocument('b'), 'b', { documentKey: 'b' }));
    state = reducer(state, getDocumentAsync.fulfilled(makeDocument('a'), 'a', { documentKey: 'a' }));
    expect(state.detail.document?.key).toEqual('b');
    expect(state.detail.status).toEqual('idle');
  });

  it('ignores a failure of an older request', () => {
    let state = reducer(undefined, getDocumentAsync.pending('a', { documentKey: 'a' }));
    state = reducer(state, getDocumentAsync.pending('b', { documentKey: 'b' }));
    state = reducer(state, getDocumentAsync.fulfilled(makeDocument('b'), 'b', { documentKey: 'b' }));
    state = reducer(state, getDocumentAsync.rejected(new Error('not found'), 'a', { documentKey: 'a' }));
    expect(state.detail.document?.key).toEqual('b');
    expect(state.detail.status).toEqual('idle');
  });
});

describe('Document list', () => {
  const listArgs = { isForward: false };
  const listResult = { data: [makeDocument('x'), makeDocument('y')], hasNext: false, hasPrevious: false };
  const searchArgs = { documentQuery: 's' };
  const searchResult = { totalCount: 1, documents: [makeDocument('s1')] };

  it('keeps the full list when a search finishes after the search was cleared', () => {
    let state = reducer(undefined, searchDocumentsAsync.pending('search', searchArgs));
    state = reducer(state, listDocumentsAsync.pending('list', listArgs));
    state = reducer(state, listDocumentsAsync.fulfilled(listResult, 'list', listArgs));
    state = reducer(state, searchDocumentsAsync.fulfilled(searchResult, 'search', searchArgs));
    expect(state.list.type).toEqual('all');
    expect(state.list.totalCount).toEqual(null);
    expect(state.list.documents.map((doc) => doc.key)).toEqual(['x', 'y']);
  });

  it('keeps search results when an older list page finishes later', () => {
    let state = reducer(undefined, listDocumentsAsync.pending('list', listArgs));
    state = reducer(state, searchDocumentsAsync.pending('search', searchArgs));
    state = reducer(state, searchDocumentsAsync.fulfilled(searchResult, 'search', searchArgs));
    state = reducer(state, listDocumentsAsync.rejected(new Error('deadline'), 'list', listArgs));
    state = reducer(state, listDocumentsAsync.fulfilled(listResult, 'list', listArgs));
    expect(state.list.type).toEqual('search');
    expect(state.list.status).toEqual('idle');
    expect(state.list.documents.map((doc) => doc.key)).toEqual(['s1']);
  });
});
