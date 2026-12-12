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

import { useState, useCallback, useEffect, useRef } from 'react';
import { Link, useLocation, useParams, useNavigationType } from 'react-router-dom';
import { fromUnixTime, format } from 'date-fns';
import classNames from 'classnames';
import { useAppDispatch, useAppSelector } from 'app/hooks';
import {
  selectDocumentList,
  listDocumentsAsync,
  searchDocumentsAsync,
  removeDocumentByAdminAsync,
} from './documentsSlice';
import { selectCurrentProject } from 'features/projects/projectsSlice';
import { Button, SearchBar, Icon, Checkbox, Modal } from 'components';
import { selectPreferences } from 'features/users/usersSlice';
import { formatNumber } from '../../utils/format';
import { getErrorMessage, isDocumentAttached } from './handledError';

// Keep in step with DOCUMENTS_LIMIT in documentsSlice.ts.
const PAGE_SIZE = 15;

type ListArgs = { isForward: boolean; previousID?: string };
type DeleteResult = { key: string; error: string | null };

export function DocumentList({ isDetailOpen = false }: { isDetailOpen?: boolean }) {
  const dispatch = useAppDispatch();
  const params = useParams();
  const documentKey = params.documentKey || '';
  const { type: queryType, totalCount, documents, hasPrevious, hasNext, status } = useAppSelector(selectDocumentList);
  const { project: currentProject } = useAppSelector(selectCurrentProject);
  const { use24HourClock } = useAppSelector(selectPreferences);
  const navigationType = useNavigationType();
  const location = useLocation();
  const previousProjectName = location.state?.previousProjectName;
  const [selectedDocKeys, setSelectedDocKeys] = useState<Array<string>>([]);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteResults, setDeleteResults] = useState<Array<DeleteResult> | null>(null);
  // page and lastListArgs let a reload after deleting stay on the current page.
  const [page, setPage] = useState(1);
  const lastListArgs = useRef<ListArgs>({ isForward: false });
  // pageCursors maps a page number to the cursor that first opened it with Next.
  const pageCursors = useRef(new Map<number, string | undefined>());

  const [query, SetQuery] = useState<string>('');
  // searchedQuery is the submitted query whose results are on screen.
  const [searchedQuery, setSearchedQuery] = useState<string | null>(null);
  const handleChangeQuery = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    SetQuery(e.target.value);
  }, []);

  const loadPage = useCallback(
    (args: ListArgs, nextPage: number) => {
      lastListArgs.current = args;
      if (!args.isForward) pageCursors.current.set(nextPage, args.previousID);
      setPage(nextPage);
      setSelectedDocKeys([]);
      return dispatch(listDocumentsAsync(args));
    },
    [dispatch],
  );

  const handlePrevBtnClicked = useCallback(() => {
    loadPage({ isForward: true, previousID: documents[0].id }, Math.max(1, page - 1));
  }, [loadPage, documents, page]);

  const handleNextBtnClicked = useCallback(() => {
    const lastDocument = documents[documents.length - 1];
    loadPage({ isForward: false, previousID: lastDocument.id }, page + 1);
  }, [loadPage, documents, page]);

  const handleClearSearch = useCallback(() => {
    SetQuery('');
    setSearchedQuery(null);
    setDeleteResults(null);
    loadPage({ isForward: false }, 1);
  }, [loadPage]);

  const handleSearch = useCallback(
    (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      setDeleteResults(null);
      if (query === '') {
        handleClearSearch();
        return;
      }

      // A new search hides the earlier rows, so their selection must not carry over.
      setSelectedDocKeys([]);
      setSearchedQuery(query);
      dispatch(
        searchDocumentsAsync({
          documentQuery: query,
        }),
      );
    },
    [dispatch, query, handleClearSearch],
  );

  const handleDeleteConfirm = useCallback(async () => {
    setIsDeleting(true);
    const keys = [...selectedDocKeys];
    const results = await Promise.all(
      keys.map(async (docKey): Promise<DeleteResult> => {
        const result = await dispatch(removeDocumentByAdminAsync({ documentKey: docKey, force: false }));
        if (!removeDocumentByAdminAsync.rejected.match(result)) return { key: docKey, error: null };
        return {
          key: docKey,
          error: isDocumentAttached(result.payload) ? 'clients are still attached' : getErrorMessage(result.payload),
        };
      }),
    );
    setIsDeleting(false);
    setIsDeleteModalOpen(false);
    setDeleteResults(results);
    setSelectedDocKeys([]);

    if (searchedQuery !== null) {
      dispatch(searchDocumentsAsync({ documentQuery: searchedQuery }));
      return;
    }
    // Reload the same page. A page reached with Prev ends at the next page, so
    // reloading it as is would pull in rows from the page before it. Reload it
    // from the cursor that first opened it instead.
    let args = lastListArgs.current;
    if (args.isForward && pageCursors.current.has(page)) {
      args = { isForward: false, previousID: pageCursors.current.get(page) };
      lastListArgs.current = args;
    }
    const reloaded = await dispatch(listDocumentsAsync(args));
    if (!listDocumentsAsync.fulfilled.match(reloaded)) return;
    // If it emptied out, go back to the first page.
    if (reloaded.payload.data.length === 0 && args.previousID) {
      loadPage({ isForward: false }, 1);
      return;
    }
    // If nothing comes before it any more, it is the first page.
    if (!reloaded.payload.hasPrevious && page !== 1) {
      lastListArgs.current = { isForward: false };
      setPage(1);
    }
  }, [dispatch, selectedDocKeys, searchedQuery, loadPage, page]);

  // Load documents when the component mounts or the current project changes.
  const projectName = currentProject?.name;
  useEffect(() => {
    if (!projectName) return;

    SetQuery('');
    setSearchedQuery(null);
    setDeleteResults(null);
    pageCursors.current.clear();
    loadPage({ isForward: false }, 1);
  }, [projectName, loadPage]);

  // Reload on browser back/forward. The mount effect above already covers the first render.
  // Back or forward between documents keeps the sidebar list where it was.
  const isMounted = useRef(false);
  useEffect(() => {
    if (!isMounted.current) {
      isMounted.current = true;
      return;
    }
    if (navigationType !== 'POP' || !projectName || documentKey) return;

    loadPage({ isForward: false }, 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  const deletedCount = deleteResults?.filter((result) => result.error === null).length ?? 0;
  const failedResults = deleteResults?.filter((result) => result.error !== null) ?? [];
  const rangeStart = (page - 1) * PAGE_SIZE + 1;

  return (
    <>
      <SearchBar
        placeholder="Search documents by key prefix"
        autoComplete="off"
        onChange={handleChangeQuery}
        value={query}
        onSubmit={handleSearch}
      >
        {selectedDocKeys.length > 0 && (
          <Button.Box>
            <span className="selected_count" aria-live="polite">
              {selectedDocKeys.length} selected
            </span>
            <Button icon={<Icon type="trash" />} outline={false} size="sm" onClick={() => setIsDeleteModalOpen(true)}>
              Delete
            </Button>
            <Button icon={<Icon type="close" />} outline={false} size="sm" onClick={() => setSelectedDocKeys([])}>
              Cancel
            </Button>
          </Button.Box>
        )}
      </SearchBar>
      {(searchedQuery !== null || deleteResults) && !isDetailOpen && (
        <div className="list_status" role="status">
          {searchedQuery !== null && (
            <p>
              {status === 'idle' &&
                (totalCount !== null && totalCount > documents.length
                  ? `${documents.length} of ${formatNumber(totalCount)} results`
                  : `${documents.length} ${documents.length === 1 ? 'result' : 'results'}`)}{' '}
              for keys starting with "{searchedQuery}" ·{' '}
              <button type="button" className="btn_text" onClick={handleClearSearch}>
                Clear search
              </button>
            </p>
          )}
          {deleteResults && (
            <p>
              {deletedCount > 0 && `Deleted ${deletedCount} ${deletedCount === 1 ? 'document' : 'documents'}. `}
              {failedResults.length > 0 &&
                `Not deleted: ${failedResults.map((result) => `${result.key} (${result.error})`).join(', ')}.`}
            </p>
          )}
        </div>
      )}
      <div className="document_table is_edit">
        {!isDetailOpen && (
          <div className="thead">
            <span className="th id">Key</span>
            <span className="th updated">Last Updated</span>
            <span className="th connections">Clients</span>
            <span className="th select">
              <button
                type="button"
                className="btn_all_check"
                aria-label="Select all documents"
                aria-pressed={documents.length > 0 && selectedDocKeys.length === documents.length}
                onClick={() => {
                  if (selectedDocKeys.length === documents.length) {
                    setSelectedDocKeys([]);
                    return;
                  }

                  setSelectedDocKeys(documents.map((doc) => doc.key));
                }}
              >
                {documents.length ? 'Select All' : ''}
              </button>
            </span>
          </div>
        )}
        {status === 'loading' && (
          <div className="box_skeleton">
            <p className="blind">Loading</p>
            <div className="box_flex">
              <div className="skeleton"></div>
              <div className="skeleton is_small"></div>
              <div className="skeleton"></div>
              <div className="skeleton is_small"></div>
            </div>
            <div className="box_flex">
              <div className="skeleton"></div>
              <div className="skeleton is_small"></div>
              <div className="skeleton"></div>
              <div className="skeleton is_small"></div>
            </div>
            <div className="box_flex">
              <div className="skeleton"></div>
              <div className="skeleton is_small"></div>
              <div className="skeleton"></div>
              <div className="skeleton is_small"></div>
            </div>
            <div className="box_flex">
              <div className="skeleton"></div>
              <div className="skeleton is_small"></div>
              <div className="skeleton"></div>
              <div className="skeleton is_small"></div>
            </div>
            <div className="box_flex">
              <div className="skeleton"></div>
              <div className="skeleton is_small"></div>
              <div className="skeleton"></div>
              <div className="skeleton is_small"></div>
            </div>
            <div className="box_flex">
              <div className="skeleton"></div>
              <div className="skeleton is_small"></div>
              <div className="skeleton"></div>
              <div className="skeleton is_small"></div>
            </div>
          </div>
        )}
        {status === 'failed' && (
          <div className="placeholder_box no_bg" role="alert">
            <p className="desc">
              {queryType === 'search' ? 'Search failed.' : 'Could not load documents.'}
              <br />
              Please try refreshing the page.
            </p>
          </div>
        )}
        {status === 'idle' && (
          <ul className="tbody_list">
            {documents.map((document) => {
              const { key, attachedClients, updatedAt, schemaKey } = document;
              return (
                <li key={key} className="tbody_item">
                  <Link to={`./${key}`} className={classNames('link', { is_active: key === documentKey })}>
                    <span className="td id">
                      {key}
                      {schemaKey && <span className="badge">{schemaKey}</span>}
                    </span>
                    {!isDetailOpen && (
                      <>
                        <span className="td updated">
                          {format(
                            fromUnixTime(updatedAt),
                            `MMM d${new Date().getFullYear() === fromUnixTime(updatedAt).getFullYear() ? '' : ', yyyy'}, ${use24HourClock ? 'HH:mm' : 'h:mm a'}`,
                          )}
                        </span>
                        {queryType === 'search' ? (
                          // Search results do not carry the attached client count.
                          <span className="td connections" title="Not available in search results">
                            –
                          </span>
                        ) : (
                          <span className="td connections">{formatNumber(attachedClients)}</span>
                        )}
                      </>
                    )}
                  </Link>
                  {!isDetailOpen && (
                    <span className="td select">
                      <Checkbox
                        id={key}
                        aria-label={`Select ${key}`}
                        onChange={() => {
                          setSelectedDocKeys((prev) => {
                            if (prev.includes(key)) {
                              return prev.filter((item) => item !== key);
                            }
                            return [...prev, key];
                          });
                        }}
                        checked={selectedDocKeys.includes(key)}
                      />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {status === 'idle' && documents.length === 0 && (
          <div className="placeholder_box no_bg">
            <p className="desc">
              {queryType === 'search'
                ? 'No document keys start with this text.'
                : 'There are no documents. Documents appear here once a client attaches one.'}
            </p>
          </div>
        )}
      </div>
      {documents.length > 0 && queryType === 'all' && (
        <div className="pagination">
          {!isDetailOpen && status === 'idle' && (
            <span className="page_range">
              {rangeStart}–{rangeStart + documents.length - 1}
            </span>
          )}
          <Button.Box>
            <Button onClick={handlePrevBtnClicked} disabled={!hasPrevious} outline icon={<Icon type="previous" />}>
              Prev
            </Button>
            <Button onClick={handleNextBtnClicked} disabled={!hasNext} outline icon={<Icon type="next" />}>
              Next
            </Button>
          </Button.Box>
        </div>
      )}
      {isDeleteModalOpen && (
        <Modal onClose={() => !isDeleting && setIsDeleteModalOpen(false)}>
          <Modal.Top>
            <Icon type="alert" className="red_0" />
          </Modal.Top>
          <Modal.Content>
            <Modal.Title>
              Delete {selectedDocKeys.length} {selectedDocKeys.length === 1 ? 'document' : 'documents'}?
            </Modal.Title>
            <ul className="delete_key_list">
              {selectedDocKeys.map((key) => (
                <li key={key}>{key}</li>
              ))}
            </ul>
            <Modal.Description>Documents with attached clients are not deleted.</Modal.Description>
          </Modal.Content>
          <Modal.Bottom>
            <Button.Box fullWidth>
              <Button outline disabled={isDeleting} onClick={() => setIsDeleteModalOpen(false)}>
                No, cancel
              </Button>
              <Button color="danger" disabled={isDeleting} onClick={handleDeleteConfirm}>
                {isDeleting ? 'Deleting…' : 'Yes, delete'}
              </Button>
            </Button.Box>
          </Modal.Bottom>
        </Modal>
      )}
    </>
  );
}
