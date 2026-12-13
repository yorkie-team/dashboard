/*
 * Copyright 2022 The Yorkie Authors. All rights reserved.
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

import { createSlice } from '@reduxjs/toolkit';
import { createAppThunk } from 'app/appThunk';
import { RootState } from 'app/store';
import {
  getDocument,
  listDocuments,
  DocumentSummary,
  searchDocuments,
  removeDocumentByAdmin,
  compactDocumentByAdmin,
  listRevisions,
  getRevision,
  restoreRevision,
  RevisionSummary,
  listChangeDigests,
  ChangeDigest,
  HistoryRange,
  RPCError,
} from 'api';
import { handledError } from './handledError';
import { MAX_CLIENT_KEYS } from './changes';

export interface DocumentsState {
  list: {
    type: 'all' | 'search';
    totalCount: number | null;
    documents: Array<DocumentSummary>;
    hasPrevious: boolean;
    hasNext: boolean;
    status: 'idle' | 'loading' | 'failed';
    // requestId is the latest list or search request. Results of older ones are dropped.
    requestId: string | null;
  };
  detail: {
    document: DocumentSummary | null;
    status: 'idle' | 'loading' | 'failed';
    // requestId is the latest document request. Results of older ones are dropped.
    requestId: string | null;
  };
  revisions: {
    list: Array<RevisionSummary>;
    totalCount: number;
    selectedRevision: RevisionSummary | null;
    status: 'idle' | 'loading' | 'failed';
    // requestId is the latest revision request. Results of older ones are dropped,
    // so stepping quickly never leaves an earlier revision on screen.
    requestId: string | null;
    hasMore: boolean;
    isLoadingMore: boolean;
    offset: number;
  };
  changes: ChangesState;
}

// ChangesQuery is what the Changes view asks for. Every page of one query uses
// the same filter and direction, and the epoch of its first page.
export type ChangesQuery = {
  documentKey: string;
  clientKeys: Array<string>;
  isForward: boolean;
  // previousSeq is the exclusive anchor of the first page: 0 means the latest
  // change going backward, or the first change going forward.
  previousSeq: number;
  // epoch, when set, pins the first page to an epoch, e.g. a revision's.
  epoch?: number;
};

export type ChangesState = {
  query: ChangesQuery | null;
  list: Array<ChangeDigest>;
  history: HistoryRange | null;
  // epoch is the epoch of the first page; later pages pass it as
  // expected_epoch so that a compaction between pages fails instead of
  // returning seqs from a different history.
  epoch: number | null;
  nextSeq: number;
  hasMore: boolean;
  status: 'idle' | 'loading' | 'failed';
  isLoadingMore: boolean;
  // compacted is true when the document was compacted after the query's epoch.
  compacted: boolean;
  // errorMessage explains a failure the view can describe, e.g. a filter
  // the server refuses.
  errorMessage: string | null;
  // requestId is the request id of the current first page, and
  // appendRequestId that of the page being appended to it. Responses to any
  // other request belong to a replaced list and are dropped, even when the
  // query is the same, e.g. a refetch while an older page is in flight.
  requestId: string | null;
  appendRequestId: string | null;
};

export const ErrHistoryCompacted = 'ErrHistoryCompacted';

// CHANGES_ERROR_MESSAGES describes the ListChanges failures that the view
// shows inline instead of the global error modal.
export const CHANGES_ERROR_MESSAGES: Record<string, string> = {
  ErrTooManyChangeFilters: `Too many client keys. Filter by at most ${MAX_CLIENT_KEYS} keys.`,
  ErrTooManyActorsToResolve: 'Too many clients have edited this document to filter by key.',
};

const initialState: DocumentsState = {
  list: {
    type: 'all',
    totalCount: null,
    documents: [],
    hasPrevious: false,
    hasNext: false,
    status: 'idle',
    requestId: null,
  },
  detail: {
    document: null,
    status: 'idle',
    requestId: null,
  },
  revisions: {
    list: [],
    totalCount: 0,
    selectedRevision: null,
    status: 'idle',
    requestId: null,
    hasMore: true,
    isLoadingMore: false,
    offset: 0,
  },
  changes: {
    query: null,
    list: [],
    history: null,
    epoch: null,
    nextSeq: 0,
    hasMore: false,
    status: 'idle',
    isLoadingMore: false,
    compacted: false,
    errorMessage: null,
    requestId: null,
    appendRequestId: null,
  },
};

const DOCUMENTS_LIMIT = 15;
const HISTORIES_LIMIT = 20;
export const CHANGES_PAGE_SIZE = 50;

export const listDocumentsAsync = createAppThunk(
  'documents/listDocuments',
  async (params: {
    isForward: boolean;
    previousID?: string;
  }): Promise<{
    data: Array<DocumentSummary>;
    hasNext: boolean;
    hasPrevious: boolean;
  }> => {
    const { isForward, previousID = '' } = params;
    const documents = await listDocuments(previousID, DOCUMENTS_LIMIT + 1, isForward);

    return getPaginationData({ data: documents, isForward, previousID, pageSize: DOCUMENTS_LIMIT });
  },
);

export const getDocumentAsync = createAppThunk(
  'documents/getDocument',
  handledError(async (params: { documentKey: string }): Promise<DocumentSummary> => {
    const { documentKey } = params;
    const document = await getDocument(documentKey);
    return document;
  }),
);

export const searchDocumentsAsync = createAppThunk(
  'documents/searchDocuments',
  async (params: {
    documentQuery: string;
  }): Promise<{
    totalCount: number;
    documents: Array<DocumentSummary>;
  }> => {
    const { documentQuery } = params;
    const res = await searchDocuments(documentQuery, DOCUMENTS_LIMIT);

    return {
      totalCount: res.totalCount,
      documents: res.documents,
    };
  },
);

export const removeDocumentByAdminAsync = createAppThunk(
  'documents/removeDocumentByAdmin',
  handledError(async (params: { documentKey: string; force: boolean }): Promise<void> => {
    const { documentKey, force } = params;
    await removeDocumentByAdmin(documentKey, force);
  }),
);

export const compactDocumentAsync = createAppThunk(
  'documents/compactDocument',
  async (params: { documentKey: string; force: boolean }): Promise<boolean> => {
    const { documentKey, force } = params;
    return await compactDocumentByAdmin(documentKey, force);
  },
);

export const listRevisionsAsync = createAppThunk(
  'documents/listRevisions',
  async (params: {
    projectName: string;
    documentKey: string;
    pageSize: number;
    offset: number;
    isForward: boolean;
    append?: boolean;
  }): Promise<{
    revisions: Array<RevisionSummary>;
    totalCount: number;
    append: boolean;
  }> => {
    const { projectName, documentKey, pageSize, offset, isForward, append = false } = params;
    const result = await listRevisions(projectName, documentKey, pageSize, offset, isForward);
    return { ...result, append };
  },
);

export const getRevisionAsync = createAppThunk(
  'documents/getRevision',
  async (params: { projectName: string; documentKey: string; revisionId: string }): Promise<RevisionSummary> => {
    const { projectName, documentKey, revisionId } = params;
    const revision = await getRevision(projectName, documentKey, revisionId);
    return revision;
  },
);

// getBaseRevisionAsync fetches the revision a comparison starts from. It keeps
// no state: the History view caches the result, and a failure shows inline.
export const getBaseRevisionAsync = createAppThunk(
  'documents/getBaseRevision',
  handledError(async (params: { projectName: string; documentKey: string; revisionId: string }) => {
    const { projectName, documentKey, revisionId } = params;
    return getRevision(projectName, documentKey, revisionId);
  }),
);

export const restoreRevisionAsync = createAppThunk(
  'documents/restoreRevision',
  handledError(async (params: { projectName: string; documentKey: string; revisionId: string }): Promise<void> => {
    const { projectName, documentKey, revisionId } = params;
    await restoreRevision(projectName, documentKey, revisionId);
  }),
);

// getChangesPageRequest returns the ListChanges arguments of the next page of
// the given changes state, or of the first page when `append` is false.
export const getChangesPageRequest = (
  query: ChangesQuery,
  changes: Pick<ChangesState, 'epoch' | 'nextSeq'>,
  append: boolean,
): { previousSeq: number; pageSize: number; isForward: boolean; clientKeys: Array<string>; expectedEpoch?: number } => {
  if (!append) {
    return {
      previousSeq: query.previousSeq,
      pageSize: CHANGES_PAGE_SIZE,
      isForward: query.isForward,
      clientKeys: query.clientKeys,
      expectedEpoch: query.epoch,
    };
  }
  return {
    previousSeq: changes.nextSeq,
    pageSize: CHANGES_PAGE_SIZE,
    isForward: query.isForward,
    clientKeys: query.clientKeys,
    expectedEpoch: changes.epoch ?? query.epoch,
  };
};

// isCurrentChangesRequest reports whether a response belongs to the list the
// view shows now, i.e. to its first page or to the page being appended.
const isCurrentChangesRequest = (changes: ChangesState, requestId: string, append: boolean): boolean =>
  requestId === (append ? changes.appendRequestId : changes.requestId);

export const listChangesAsync = createAppThunk(
  'documents/listChanges',
  async (
    params: { query: ChangesQuery; append?: boolean },
    thunkAPI: any,
  ): Promise<{ digests: Array<ChangeDigest>; history: HistoryRange | null; nextSeq: number }> => {
    const { query, append = false } = params;
    const changes = (thunkAPI.getState() as RootState).documents.changes;
    const request = getChangesPageRequest(query, changes, append);
    const page = await listChangeDigests(query.documentKey, request);
    return { digests: page.digests, history: page.history ?? null, nextSeq: page.nextSeq };
  },
);

export const getPaginationData = <T extends {}>(params: {
  data: Array<T>;
  isForward: boolean;
  previousID: string;
  pageSize: number;
  reverse?: boolean;
}): {
  data: Array<T>;
  hasNext: boolean;
  hasPrevious: boolean;
} => {
  const { isForward, previousID, data: totalData, pageSize, reverse = false } = params;
  const isFull = totalData.length === pageSize + 1;
  const hasPreviousID = previousID !== '' && previousID !== '0';
  const hasPrevious = hasPreviousID && (isFull || !isForward);
  const hasNext = isFull || (!isFull && isForward);

  let data = reverse === isForward ? totalData.slice(0, pageSize) : totalData.slice(1, pageSize + 1);
  if (!isFull) data = totalData;
  return {
    data,
    hasPrevious: reverse ? hasNext : hasPrevious,
    hasNext: reverse ? hasPrevious : hasNext,
  };
};

export const documentSlice = createSlice({
  name: 'documents',
  initialState,
  reducers: {
    resetRevisions: (state) => {
      state.revisions = initialState.revisions;
    },
    resetChanges: (state) => {
      state.changes = initialState.changes;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(listDocumentsAsync.pending, (state, action) => {
      state.list.type = 'all';
      state.list.status = 'loading';
      state.list.requestId = action.meta.requestId;
    });
    builder.addCase(listDocumentsAsync.fulfilled, (state, action) => {
      if (action.meta.requestId !== state.list.requestId) return;
      const { data, hasPrevious, hasNext } = action.payload;
      state.list.status = 'idle';
      state.list.totalCount = null;
      state.list.documents = data;
      state.list.hasNext = hasNext;
      state.list.hasPrevious = hasPrevious;
    });
    builder.addCase(listDocumentsAsync.rejected, (state, action) => {
      if (action.meta.requestId !== state.list.requestId) return;
      state.list.status = 'failed';
    });
    builder.addCase(searchDocumentsAsync.pending, (state, action) => {
      state.list.type = 'search';
      state.list.status = 'loading';
      state.list.requestId = action.meta.requestId;
    });
    builder.addCase(searchDocumentsAsync.fulfilled, (state, action) => {
      if (action.meta.requestId !== state.list.requestId) return;
      const { totalCount, documents } = action.payload;
      state.list.status = 'idle';
      state.list.totalCount = totalCount;
      state.list.documents = documents;
    });
    builder.addCase(searchDocumentsAsync.rejected, (state, action) => {
      if (action.meta.requestId !== state.list.requestId) return;
      state.list.status = 'failed';
    });
    builder.addCase(getDocumentAsync.pending, (state, action) => {
      state.detail.status = 'loading';
      state.detail.requestId = action.meta.requestId;
    });
    builder.addCase(getDocumentAsync.fulfilled, (state, action) => {
      if (action.meta.requestId !== state.detail.requestId) return;
      state.detail.status = 'idle';
      state.detail.document = action.payload;
    });
    builder.addCase(getDocumentAsync.rejected, (state, action) => {
      if (action.meta.requestId !== state.detail.requestId) return;
      state.detail.status = 'failed';
    });
    builder.addCase(listRevisionsAsync.pending, (state, action) => {
      const isAppend = action.meta.arg.append;
      if (isAppend) {
        state.revisions.isLoadingMore = true;
      } else {
        state.revisions.status = 'loading';
      }
    });
    builder.addCase(listRevisionsAsync.fulfilled, (state, action) => {
      const { revisions, totalCount, append } = action.payload;
      state.revisions.status = 'idle';
      state.revisions.isLoadingMore = false;

      if (append) {
        state.revisions.list = [...state.revisions.list, ...revisions];
      } else {
        state.revisions.list = revisions;
      }

      // NOTE: The server may report the page length as totalCount, so a full
      // page also means older revisions may exist.
      state.revisions.totalCount = Math.max(totalCount, state.revisions.list.length);
      state.revisions.offset = state.revisions.list.length;
      state.revisions.hasMore =
        state.revisions.list.length < totalCount || revisions.length >= action.meta.arg.pageSize;
    });
    builder.addCase(listRevisionsAsync.rejected, (state, action) => {
      const isAppend = action.meta.arg.append;
      if (isAppend) {
        state.revisions.isLoadingMore = false;
      } else {
        state.revisions.status = 'failed';
      }
    });
    builder.addCase(listChangesAsync.pending, (state, action) => {
      const { query, append } = action.meta.arg;
      state.changes.compacted = false;
      if (append) {
        state.changes.isLoadingMore = true;
        state.changes.appendRequestId = action.meta.requestId;
        return;
      }
      state.changes.requestId = action.meta.requestId;
      state.changes.appendRequestId = null;
      state.changes.isLoadingMore = false;
      state.changes.errorMessage = null;
      state.changes.query = query;
      state.changes.status = 'loading';
      state.changes.list = [];
      state.changes.history = null;
      state.changes.epoch = null;
      state.changes.nextSeq = 0;
      state.changes.hasMore = false;
    });
    builder.addCase(listChangesAsync.fulfilled, (state, action) => {
      const { append = false, query } = action.meta.arg;
      if (!isCurrentChangesRequest(state.changes, action.meta.requestId, append)) return;
      const { digests, history, nextSeq } = action.payload;
      // The server sorts every page by server_seq ascending, backward pages
      // included, so reverse those to keep the list newest first.
      const rows = query.isForward ? digests : [...digests].reverse();
      state.changes.status = 'idle';
      state.changes.isLoadingMore = false;
      state.changes.appendRequestId = null;
      state.changes.list = append ? [...state.changes.list, ...rows] : rows;
      if (history) state.changes.history = history;
      if (!append) state.changes.epoch = history?.epoch ?? action.meta.arg.query.epoch ?? null;
      state.changes.nextSeq = nextSeq;
      state.changes.hasMore = nextSeq > 0;
    });
    builder.addCase(listChangesAsync.rejected, (state, action) => {
      const { append = false } = action.meta.arg;
      if (!isCurrentChangesRequest(state.changes, action.meta.requestId, append)) {
        // The list this request belonged to is gone, so nobody waits for it.
        action.meta.isHandledError = true;
        return;
      }
      state.changes.isLoadingMore = false;
      state.changes.appendRequestId = null;
      state.changes.status = append ? 'idle' : 'failed';
      const error = action.payload?.error;
      const errorCode = error instanceof RPCError ? error.errorCode : undefined;
      if (errorCode === ErrHistoryCompacted) {
        state.changes.compacted = true;
        state.changes.hasMore = false;
        action.meta.isHandledError = true;
      } else if (errorCode && CHANGES_ERROR_MESSAGES[errorCode]) {
        state.changes.errorMessage = CHANGES_ERROR_MESSAGES[errorCode];
        state.changes.hasMore = false;
        action.meta.isHandledError = true;
      }
    });
    builder.addCase(getRevisionAsync.pending, (state, action) => {
      state.revisions.status = 'loading';
      state.revisions.requestId = action.meta.requestId;
    });
    builder.addCase(getRevisionAsync.fulfilled, (state, action) => {
      if (state.revisions.requestId !== action.meta.requestId) return;
      state.revisions.status = 'idle';
      state.revisions.selectedRevision = action.payload;
    });
    builder.addCase(getRevisionAsync.rejected, (state, action) => {
      if (state.revisions.requestId !== action.meta.requestId) return;
      state.revisions.status = 'failed';
    });
  },
});

export const { resetRevisions, resetChanges } = documentSlice.actions;

export const selectDocumentList = (state: RootState) => state.documents.list;
export const selectDocumentDetail = (state: RootState) => state.documents.detail;
export const selectDocumentRevisions = (state: RootState) => state.documents.revisions;
export const selectDocumentChanges = (state: RootState) => state.documents.changes;

export default documentSlice.reducer;
