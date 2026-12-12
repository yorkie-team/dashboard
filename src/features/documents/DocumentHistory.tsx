/*
 * Copyright 2025 The Yorkie Authors. All rights reserved.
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

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { fromUnixTime, format } from 'date-fns';
import { useAppDispatch, useAppSelector } from 'app/hooks';
import { RevisionSummary } from 'api';
import { selectPreferences } from 'features/users/usersSlice';
import { selectCurrentProject } from 'features/projects/projectsSlice';
import {
  selectDocumentRevisions,
  listRevisionsAsync,
  getRevisionAsync,
  getBaseRevisionAsync,
  restoreRevisionAsync,
  resetRevisions,
} from './documentsSlice';
import { Icon, Button, CodeBlock, Modal, InputToggle } from 'components';
import { useClipboard } from 'hooks';
import { formatYSON } from 'utils';
import { getErrorMessage } from './handledError';
import { RevisionTimeline } from './RevisionTimeline';
import { RevisionDiffView } from './RevisionDiffView';
import { diffSnapshots } from './revisionDiff';
import { describeChangeRange, pickBaseId, HistoryView } from './historyCompare';

// Keep in step with VIRTUALIZE_MIN_LENGTH in CodeBlock.tsx. Above it, the
// snapshot renders one line per row, so lines cannot wrap.
const VIRTUALIZE_MIN_LENGTH = 100 * 1024;

const VIEWS: Array<{ value: HistoryView; label: string }> = [
  { value: 'snapshot', label: 'Snapshot' },
  { value: 'diff', label: 'Diff' },
  { value: 'split', label: 'Side by side' },
];

function toYSON(snapshot: string): string {
  if (!snapshot) return '{}';
  try {
    return formatYSON(snapshot);
  } catch (e) {
    // If formatting fails, show the original
    return snapshot;
  }
}

export function DocumentHistory() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const params = useParams();
  const documentKey = params.documentKey || '';
  const { project: currentProject } = useAppSelector(selectCurrentProject);
  const { list, selectedRevision, status, hasMore, isLoadingMore, offset, totalCount } =
    useAppSelector(selectDocumentRevisions);
  const { use24HourClock } = useAppSelector(selectPreferences);
  const [selectedRevisionId, setSelectedRevisionId] = useState<string | null>(null);
  const [showRestoreModal, setShowRestoreModal] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [wrapLines, setWrapLines] = useState(true);
  // True once the first list request for this document has finished, so an empty list means "none", not "loading".
  const [hasLoaded, setHasLoaded] = useState(false);
  const [view, setView] = useState<HistoryView>('snapshot');
  const [rangeMode, setRangeMode] = useState(false);
  // The older end of the range in range mode; null compares with the previous revision.
  const [rangeFromId, setRangeFromId] = useState<string | null>(null);
  const [baseRevision, setBaseRevision] = useState<RevisionSummary | null>(null);
  const [baseError, setBaseError] = useState<string | null>(null);
  // Revisions do not change once created, so a fetched base is kept for the visit.
  const baseCache = useRef(new Map<string, RevisionSummary>());
  const clipboard = useClipboard();

  // Reset selection and revisions state when project or document changes
  useEffect(() => {
    setSelectedRevisionId(null);
    setHasLoaded(false);
    setRangeFromId(null);
    baseCache.current = new Map();
    dispatch(resetRevisions());
  }, [dispatch, currentProject?.id, documentKey]);

  // Load revisions when project or document changes
  useEffect(() => {
    if (!currentProject || !documentKey) return;

    const loadRevisions = async () => {
      const result = await dispatch(
        listRevisionsAsync({
          projectName: currentProject.name,
          documentKey,
          pageSize: 100,
          offset: 0,
          isForward: false,
        }),
      ).unwrap();

      // After loading revisions, select the first one
      if (result.revisions.length > 0) {
        const latestRevision = result.revisions[0];
        setSelectedRevisionId(latestRevision.id);
        dispatch(
          getRevisionAsync({
            projectName: currentProject.name,
            documentKey,
            revisionId: latestRevision.id,
          }),
        );
      }
    };

    loadRevisions()
      .then(() => setHasLoaded(true))
      .catch(() => {
        // The slice records the failure; the empty messages stay hidden.
      });
  }, [dispatch, currentProject, documentKey]);

  const handleRevisionClick = useCallback(
    (revisionId: string) => {
      if (!currentProject) return;

      setSelectedRevisionId(revisionId);
      dispatch(
        getRevisionAsync({
          projectName: currentProject.name,
          documentKey,
          revisionId,
        }),
      );
    },
    [dispatch, currentProject, documentKey],
  );

  const handleRestoreClick = () => {
    setRestoreError(null);
    setShowRestoreModal(true);
  };

  const handleRestoreConfirm = async () => {
    if (!selectedRevision || !currentProject) return;

    setIsRestoring(true);
    setRestoreError(null);
    const result = await dispatch(
      restoreRevisionAsync({
        projectName: currentProject.name,
        documentKey,
        revisionId: selectedRevision.id,
      }),
    );
    setIsRestoring(false);
    if (restoreRevisionAsync.rejected.match(result)) {
      setRestoreError(`Could not restore this revision: ${getErrorMessage(result.payload)}. Try again.`);
      return;
    }
    setShowRestoreModal(false);
    navigate('..', { relative: 'path' });
  };

  const selectedIndex = list.findIndex((rev) => rev.id === selectedRevisionId);
  // Revisions are listed newest first. The absolute number is known only when the server reports the real total.
  const isTotalKnown = totalCount > list.length || !hasMore;
  const getNumber = useCallback(
    (id: string): number | null => {
      const index = list.findIndex((rev) => rev.id === id);
      return isTotalKnown && index >= 0 ? totalCount - index : null;
    },
    [list, isTotalKnown, totalCount],
  );
  const revisionNumber = selectedRevisionId ? getNumber(selectedRevisionId) : null;

  const loadMoreRevisions = useCallback(() => {
    if (!currentProject || !hasMore || isLoadingMore) return;

    dispatch(
      listRevisionsAsync({
        projectName: currentProject.name,
        documentKey,
        pageSize: 100,
        offset,
        isForward: false,
        append: true,
      }),
    );
  }, [dispatch, currentProject, documentKey, hasMore, isLoadingMore, offset]);

  // Auto-load more when the selection reaches near the oldest loaded revision
  useEffect(() => {
    const threshold = 10; // Load more when within 10 items from the end
    if (selectedIndex >= list.length - threshold && hasMore && !isLoadingMore && selectedIndex >= 0) {
      loadMoreRevisions();
    }
  }, [selectedIndex, list.length, hasMore, isLoadingMore, loadMoreRevisions]);

  const isComparing = view !== 'snapshot';
  const baseId = isComparing ? pickBaseId(list, selectedRevisionId, rangeMode ? rangeFromId : null) : null;
  const baseSummary = baseId ? list.find((rev) => rev.id === baseId) || null : null;
  const selectedSummary = selectedIndex >= 0 ? list[selectedIndex] : null;

  // Fetch the snapshot the comparison starts from.
  useEffect(() => {
    setBaseError(null);
    if (!baseId || !currentProject) {
      setBaseRevision(null);
      return;
    }
    const cached = baseCache.current.get(baseId);
    if (cached) {
      setBaseRevision(cached);
      return;
    }
    setBaseRevision(null);
    let cancelled = false;
    dispatch(getBaseRevisionAsync({ projectName: currentProject.name, documentKey, revisionId: baseId })).then(
      (result) => {
        if (cancelled) return;
        if (getBaseRevisionAsync.fulfilled.match(result)) {
          baseCache.current.set(baseId, result.payload);
          setBaseRevision(result.payload);
        } else {
          setBaseError(getErrorMessage(result.payload));
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [dispatch, baseId, currentProject, documentKey]);

  const isSelectedLoaded = !!selectedRevision && selectedRevision.id === selectedRevisionId;
  const snapshotYSON = isSelectedLoaded ? toYSON(selectedRevision.snapshot) : '';
  const canWrap = snapshotYSON.length <= VIRTUALIZE_MIN_LENGTH;

  const diffResult = useMemo(() => {
    if (!isComparing || !isSelectedLoaded || !baseRevision || baseRevision.id !== baseId) return null;
    return diffSnapshots(toYSON(baseRevision.snapshot), snapshotYSON);
  }, [isComparing, isSelectedLoaded, baseRevision, baseId, snapshotYSON]);

  const formatShortDate = (createdAt: number) =>
    format(fromUnixTime(createdAt), `MMM d, ${use24HourClock ? 'HH:mm' : 'h:mm a'}`);

  const describeRevision = (rev: RevisionSummary) => {
    const number = getNumber(rev.id);
    return [number !== null ? `Revision ${number}` : 'Revision', rev.label, formatShortDate(rev.createdAt)]
      .filter(Boolean)
      .join(' · ');
  };
  const shortName = (rev: RevisionSummary) => {
    const number = getNumber(rev.id);
    return number !== null ? `Revision ${number}` : rev.label || 'this revision';
  };

  const changeRange = baseSummary && selectedSummary ? describeChangeRange(baseSummary, selectedSummary) : null;

  const handleViewChange = (next: HistoryView) => {
    setView(next);
    if (next === 'snapshot') setRangeMode(false);
  };

  const handleRangeToggle = (checked: boolean) => {
    setRangeMode(checked);
    setRangeFromId(null);
    if (checked && view === 'snapshot') setView('split');
  };

  const handleRangeChange = (fromId: string, toId: string) => {
    setRangeFromId(fromId);
    handleRevisionClick(toId);
  };

  const renderCompareBody = () => {
    if (!selectedSummary) return null;
    if (!baseId) {
      return (
        <div className="empty_state">
          {hasMore ? (
            <>
              The revision before this one is not loaded yet.{' '}
              <button type="button" className="btn_load_older" onClick={loadMoreRevisions} disabled={isLoadingMore}>
                {isLoadingMore ? 'Loading…' : 'Load older'}
              </button>
            </>
          ) : (
            'This is the oldest revision, so there is nothing before it to compare.'
          )}
        </div>
      );
    }
    if (baseError) {
      return (
        <div className="empty_state" role="alert">
          Could not load {baseSummary ? shortName(baseSummary) : 'the earlier revision'}: {baseError}.
        </div>
      );
    }
    return (
      <RevisionDiffView
        result={diffResult}
        layout={view === 'split' ? 'split' : 'unified'}
        oldLabel={baseSummary ? describeRevision(baseSummary) : ''}
        newLabel={describeRevision(selectedSummary)}
        wrapLines={wrapLines}
      />
    );
  };

  return (
    <div className="detail_content" style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      <div className="document_header">
        <div className="title_box">
          <Link to=".." relative="path" className="btn_back" aria-label="Back to document">
            <Icon type="arrowBack" />
          </Link>
          <div className="title_inner">
            <strong className="title">{documentKey} - History</strong>
            {revisionNumber !== null && <span className="date">Revision {revisionNumber}</span>}
          </div>
        </div>
      </div>

      {/* Revision Timeline */}
      <div className="revision_slider_container">
        <div className="revision_info">
          <div className="revision_title">
            {isComparing && baseSummary && selectedSummary ? (
              <>
                {shortName(baseSummary)} → {shortName(selectedSummary)}
                {selectedSummary.label && ` - ${selectedSummary.label}`}
                <span className="revision_date">
                  {formatShortDate(baseSummary.createdAt)} → {formatShortDate(selectedSummary.createdAt)}
                </span>
              </>
            ) : (
              selectedRevision && (
                <>
                  Revision{revisionNumber !== null && ` ${revisionNumber}`}
                  {selectedRevision.label && `${revisionNumber !== null ? ' -' : ''} ${selectedRevision.label}`}
                  <span className="revision_date">{formatShortDate(selectedRevision.createdAt)}</span>
                </>
              )
            )}
          </div>
          <div className="revision_count" aria-live="polite">
            {selectedIndex >= 0 && `${selectedIndex + 1} of ${list.length}`}
            {hasMore &&
              (totalCount > list.length
                ? ` · ${list.length} of ${totalCount} loaded`
                : ` · newest ${list.length} loaded`)}
          </div>
          {list.length > 1 && (
            <div className="revision_range_toggle">
              <InputToggle
                id="history_compare_range"
                label="Compare a range"
                checked={rangeMode}
                setChecked={handleRangeToggle}
                reverse
              />
            </div>
          )}
        </div>

        {list.length === 0 ? (
          <div className="no_revisions">{hasLoaded ? 'No revisions found' : ' '}</div>
        ) : (
          <RevisionTimeline
            revisions={list}
            selectedId={selectedRevisionId}
            compareId={baseId}
            rangeMode={rangeMode}
            getNumber={getNumber}
            onSelect={handleRevisionClick}
            onRangeChange={handleRangeChange}
            hasMore={hasMore}
            isLoadingMore={isLoadingMore}
            onLoadOlder={loadMoreRevisions}
            use24HourClock={use24HourClock}
          />
        )}
      </div>

      {/* Revision Detail */}
      <div className="revision_detail" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        <div className="codeblock_header" style={{ flexShrink: 0 }}>
          <div className="box_left">
            {isComparing && baseSummary && selectedSummary ? (
              <span className="history_change_range">
                {changeRange?.text}
                {changeRange?.canList && (
                  <Link
                    to={`../changes?from=${baseSummary.serverSeq}&epoch=${baseSummary.epoch}`}
                    relative="path"
                    className="history_change_range_link"
                  >
                    View changes after {shortName(baseSummary)}
                  </Link>
                )}
              </span>
            ) : (
              selectedRevision?.description && (
                <span className="revision_description">{selectedRevision.description}</span>
              )
            )}
          </div>
          <div className="box_right">
            {selectedRevision && (
              <>
                <div className="history_view_switch" role="group" aria-label="View">
                  {VIEWS.map((option) => (
                    <Button
                      key={option.value}
                      color="toggle"
                      size="sm"
                      isActive={view === option.value}
                      onClick={() => handleViewChange(option.value)}
                    >
                      {option.label}
                    </Button>
                  ))}
                </div>
                {!isComparing && selectedRevision.serverSeq > 0 && (
                  <Link
                    to={`../changes?from=${selectedRevision.serverSeq}&epoch=${selectedRevision.epoch}`}
                    relative="path"
                    className="badge"
                    style={{ textDecoration: 'none' }}
                  >
                    Changes since this version
                  </Link>
                )}
                <Button
                  color="toggle"
                  size="sm"
                  isActive={wrapLines && (isComparing || canWrap)}
                  disabled={!isComparing && !canWrap}
                  title={
                    isComparing || canWrap ? undefined : 'Large snapshots show one line per row, so lines cannot wrap'
                  }
                  onClick={() => setWrapLines((prev) => !prev)}
                >
                  Wrap lines
                </Button>
                <Button
                  onClick={() => clipboard.copy(snapshotYSON || '{}')}
                  icon={clipboard.copied ? <Icon type="check" /> : <Icon type="copy" />}
                  color="toggle"
                  outline
                  title={clipboard.copied ? 'Copied!' : 'Copy snapshot'}
                  aria-label={clipboard.copied ? 'Snapshot copied' : 'Copy snapshot'}
                />
                <Button
                  onClick={handleRestoreClick}
                  icon={<Icon type="repeat" />}
                  outline
                  disabled={selectedIndex === 0}
                  title={selectedIndex === 0 ? 'Already at latest revision' : 'Restore to this revision'}
                  aria-label="Restore to this revision"
                />
              </>
            )}
          </div>
        </div>
        <div
          className={`codeblock${wrapLines ? ' is_wrap' : ''}`}
          style={{ flex: 1, overflow: 'auto', position: 'relative', minHeight: 0 }}
        >
          {status === 'loading' && !isComparing && (
            <div className="loading_overlay">
              <div className="loading_text">Loading...</div>
            </div>
          )}
          {selectedRevision ? (
            isComparing ? (
              renderCompareBody()
            ) : (
              <CodeBlock.Code code={snapshotYSON} language="json" withLineNumbers />
            )
          ) : (
            <div className="empty_state">
              {list.length > 0
                ? 'Select a revision to view'
                : hasLoaded
                  ? 'This document has no saved revisions yet.'
                  : ''}
            </div>
          )}
        </div>
      </div>

      {showRestoreModal && (
        <Modal>
          <Modal.Top>
            <Modal.Title>Restore Document</Modal.Title>
            <Modal.CloseButton onClick={() => !isRestoring && setShowRestoreModal(false)} />
          </Modal.Top>
          <Modal.Content>
            <Modal.Description>
              Are you sure you want to restore this document to this revision?
              {selectedRevision?.label && ` (${selectedRevision.label})`}
              <br />
              <br />
              This action will update the document to the state at:
              <br />
              <strong>
                {selectedRevision &&
                  format(
                    fromUnixTime(selectedRevision.createdAt),
                    `MMM d, yyyy ${use24HourClock ? 'HH:mm:ss' : 'h:mm:ss a'}`,
                  )}
              </strong>
            </Modal.Description>
            {restoreError && (
              <p className="restore_error" role="alert">
                {restoreError}
              </p>
            )}
          </Modal.Content>
          <Modal.Bottom>
            <Button.Box fullWidth>
              <Button outline onClick={() => setShowRestoreModal(false)} disabled={isRestoring}>
                Cancel
              </Button>
              <Button onClick={handleRestoreConfirm} disabled={isRestoring}>
                {isRestoring ? 'Restoring...' : 'Restore'}
              </Button>
            </Button.Box>
          </Modal.Bottom>
        </Modal>
      )}

      <style>{`
        .project_document_page .document_detail_area .detail_content {
          width: 100% !important;
          padding-left: 0 !important;
        }

        .revision_slider_container {
          padding: 24px 20px;
          flex-shrink: 0;
        }

        .revision_info {
          margin-bottom: 12px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          /* A long label and the count wrap onto separate lines instead of overflowing. */
          flex-wrap: wrap;
          gap: 4px 12px;
          /* Holds one line while the revisions load, so the timeline below does not move. */
          min-height: 18px;
          line-height: 18px;
        }

        .revision_title {
          font-size: 13px;
          font-weight: 600;
          color: var(--gray-900);
          min-width: 0;
          overflow-wrap: anywhere;
        }

        .revision_date {
          margin-left: 12px;
          font-size: 12px;
          font-weight: 400;
          color: var(--gray-700);
        }

        .revision_count {
          margin-left: auto;
          font-size: 12px;
          color: var(--gray-700);
          /* Stay on one line beside a long revision label. */
          flex: none;
          white-space: nowrap;
        }

        .revision_range_toggle {
          flex: none;
          font-size: 12px;
        }

        .no_revisions {
          text-align: center;
          padding: 20px;
          color: var(--gray-700);
        }

        .history_change_range {
          display: flex;
          flex-wrap: wrap;
          align-items: baseline;
          gap: 4px 12px;
          font-size: 13px;
          color: var(--gray-800);
        }

        .history_change_range_link {
          font-size: 12px;
          font-weight: 600;
          color: var(--gray-900);
          text-decoration: underline;
          text-decoration-color: var(--blue-0);
          text-underline-offset: 3px;
        }

        /* The three views read as one control, apart from the toggles beside it. */
        .history_view_switch {
          display: flex;
          gap: 2px;
          padding: 2px;
          border: 1px solid var(--gray-300);
          border-radius: 6px;
          background: var(--gray-000);
        }

        .revision_detail .codeblock_header {
          min-height: 48px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-wrap: wrap;
          gap: 8px;
        }

        .revision_detail .codeblock_header .box_left {
          min-height: 24px;
          display: flex;
          align-items: center;
        }

        .revision_detail .codeblock_header .box_right {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          align-items: center;
        }

        .revision_description {
          font-size: 13px;
          color: var(--gray-700);
          font-weight: 400;
        }

        .loading_overlay {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          background-color: var(--gray-000);
          opacity: 0.9;
          z-index: 10;
        }

        .loading_text {
          text-align: center;
          color: var(--gray-700);
        }

        .btn_load_older {
          margin-left: 8px;
          padding: 0;
          font-size: 12px;
          font-weight: 600;
          color: var(--gray-900);
          text-decoration: underline;
          text-decoration-color: var(--blue-0);
          text-underline-offset: 3px;
        }

        .btn_load_older:disabled {
          color: var(--gray-700);
          text-decoration: none;
        }

        .restore_error {
          margin-top: 12px;
          font-size: 13px;
          color: var(--red-ink);
        }

        /* Long values wrap instead of scrolling sideways. Virtualized (very large) snapshots keep one line per row. */
        .codeblock.is_wrap .prism-code:not(.is_virtualized) {
          width: 100%;
        }

        .codeblock.is_wrap .prism-code:not(.is_virtualized) .token {
          white-space: pre-wrap;
          overflow-wrap: anywhere;
        }

        .empty_state {
          padding: 20px;
          text-align: center;
          color: var(--gray-700);
        }
      `}</style>
    </div>
  );
}
