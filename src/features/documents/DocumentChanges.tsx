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

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { fromUnixTime, format } from 'date-fns';
import { useAppDispatch, useAppSelector } from 'app/hooks';
import { selectPreferences } from 'features/users/usersSlice';
import { selectCurrentProject } from 'features/projects/projectsSlice';
import { Button, Icon, SearchBar } from 'components';
import { ChangeDigest } from 'api';
import { ChangesQuery, listChangesAsync, resetChanges, selectDocumentChanges } from './documentsSlice';
import { formatOperationCounts, MAX_CLIENT_KEYS, parseClientKeys } from './changes';

// parseAnchor reads the `from` and `epoch` search params that the History
// view sets to show the changes made after a revision.
function parseAnchor(from: string | null, epochParam: string | null): { seq: number; epoch: number } | null {
  // A never-compacted document is at epoch 0, so 0 is a valid epoch.
  if (!from || !epochParam) return null;
  const seq = Number(from);
  const epoch = Number(epochParam);
  if (!Number.isInteger(seq) || seq <= 0 || !Number.isInteger(epoch) || epoch < 0) return null;
  return { seq, epoch };
}

function ClientCell({ change }: { change: ChangeDigest }) {
  if (change.system) {
    return (
      <span title={change.actorId}>
        <span className="client_key">system</span>
        {change.compactedBase && <span className="change_tag">compacted base</span>}
      </span>
    );
  }
  if (!change.clientKey) {
    return (
      <span className="change_muted" title={change.actorId}>
        unknown
      </span>
    );
  }
  return (
    <span title={`${change.clientKey}\nactor ${change.actorId}`}>
      <span className="client_key">{change.clientKey}</span>
    </span>
  );
}

export function DocumentChanges() {
  const dispatch = useAppDispatch();
  const params = useParams();
  const documentKey = params.documentKey || '';
  const [searchParams, setSearchParams] = useSearchParams();
  const { project: currentProject } = useAppSelector(selectCurrentProject);
  const { use24HourClock } = useAppSelector(selectPreferences);
  const { list, history, status, hasMore, isLoadingMore, compacted, errorMessage, query } =
    useAppSelector(selectDocumentChanges);
  const [filterInput, setFilterInput] = useState('');
  const [clientKeys, setClientKeys] = useState<Array<string>>([]);
  const [filterError, setFilterError] = useState('');

  const fromParam = searchParams.get('from');
  const epochParam = searchParams.get('epoch');
  const anchor = useMemo(() => parseAnchor(fromParam, epochParam), [fromParam, epochParam]);

  const buildQuery = useCallback(
    (keys: Array<string>): ChangesQuery =>
      anchor
        ? { documentKey, clientKeys: keys, isForward: true, previousSeq: anchor.seq, epoch: anchor.epoch }
        : { documentKey, clientKeys: keys, isForward: false, previousSeq: 0 },
    [documentKey, anchor],
  );

  // The project in the route decides which credentials ListChanges uses (via
  // the interceptor); only fetch once the selected project matches it, so a
  // stale project after browser navigation never answers for another one.
  const routeProject = params.projectName;
  const projectReady = !!currentProject && currentProject.name === routeProject;

  useEffect(() => {
    dispatch(resetChanges());
  }, [dispatch, routeProject, currentProject?.id, documentKey]);

  useEffect(() => {
    if (!projectReady || !documentKey) return;
    dispatch(listChangesAsync({ query: buildQuery(clientKeys) }));
  }, [dispatch, projectReady, documentKey, buildQuery, clientKeys]);

  const handleFilterSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const keys = parseClientKeys(filterInput);
    if (keys.length > MAX_CLIENT_KEYS) {
      setFilterError(`Filter by at most ${MAX_CLIENT_KEYS} client keys; ${keys.length} were given.`);
      return;
    }
    setFilterError('');
    setClientKeys(keys);
  };

  const loadMore = () => {
    if (!query || !hasMore || isLoadingMore) return;
    dispatch(listChangesAsync({ query, append: true }));
  };

  // reloadFromLatest drops the revision anchor, if any, and lists the changes
  // of the current epoch from the newest.
  const reloadFromLatest = () => {
    if (anchor) {
      setSearchParams({});
      return;
    }
    dispatch(listChangesAsync({ query: buildQuery(clientKeys) }));
  };

  const formatDate = (createdAt: number) =>
    createdAt ? format(fromUnixTime(createdAt), `MMM d, yyyy ${use24HourClock ? 'HH:mm:ss' : 'h:mm:ss a'}`) : '';

  return (
    <div className="detail_content document_changes">
      <div className="document_header">
        <div className="title_box">
          <Link to=".." relative="path" className="btn_back" aria-label="Back to document">
            <Icon type="arrowBack" />
          </Link>
          <div className="title_inner">
            <strong className="title">{documentKey} - Changes</strong>
          </div>
        </div>
      </div>

      <div className="changes_toolbar">
        <SearchBar
          placeholder="Filter by client keys (comma separated, spaces allowed)"
          autoComplete="off"
          value={filterInput}
          onChange={(e) => {
            setFilterInput(e.target.value);
            setFilterError('');
          }}
          onSubmit={handleFilterSubmit}
        />
        {filterError && (
          <p className="changes_filter_error" role="alert">
            {filterError}
          </p>
        )}
        <p className="changes_range">
          {history && (
            <>
              Epoch {history.epoch} · last seq {history.lastSeq}
              {history.compactedAt ? ` · compacted ${formatDate(history.compactedAt)}` : ''}
            </>
          )}
          {anchor && (
            <>
              {history ? ' · ' : ''}
              after seq {anchor.seq} of epoch {anchor.epoch}, oldest first ·{' '}
              <button type="button" className="changes_link" onClick={() => setSearchParams({})}>
                Show latest
              </button>
            </>
          )}
        </p>
      </div>

      {compacted && (
        <div className="changes_notice" role="alert">
          The document was compacted, so these changes no longer match its history.{' '}
          <button type="button" className="changes_link" onClick={reloadFromLatest}>
            Reload from the latest
          </button>
        </div>
      )}

      <div className="changes_table_wrap">
        <table className="changes_table">
          <thead>
            <tr>
              <th className="seq">Seq</th>
              <th className="client">Client key</th>
              <th className="created">Created at</th>
              <th className="operations">Operations</th>
              <th className="message">Message</th>
            </tr>
          </thead>
          <tbody>
            {list.map((change) => (
              <tr key={change.serverSeq}>
                <td className="seq">{change.serverSeq}</td>
                <td className="client">
                  <ClientCell change={change} />
                </td>
                <td className="created">{formatDate(change.createdAt)}</td>
                <td className="operations">{formatOperationCounts(change.operationCounts)}</td>
                <td className="message">{change.message}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {status === 'loading' && list.length === 0 && (
          <div className="placeholder_box no_bg">
            <p className="desc">Loading...</p>
          </div>
        )}
        {status === 'idle' && list.length === 0 && (
          <div className="placeholder_box no_bg">
            <p className="desc">{clientKeys.length > 0 ? 'No changes by these client keys.' : 'No changes found.'}</p>
          </div>
        )}
        {errorMessage ? (
          <div className="placeholder_box no_bg" role="alert">
            <p className="desc">{errorMessage}</p>
          </div>
        ) : (
          status === 'failed' &&
          !compacted && (
            <div className="placeholder_box no_bg">
              <p className="desc">Failed to load changes.</p>
            </div>
          )
        )}
        {hasMore && (
          <div className="changes_more">
            <Button outline size="sm" onClick={loadMore} disabled={isLoadingMore}>
              {isLoadingMore ? 'Loading...' : 'Load more'}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
