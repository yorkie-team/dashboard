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
import { Icon, Button, CodeBlock, Modal } from 'components';
import { useClipboard } from 'hooks';
import { formatYSON } from 'utils';
import { getErrorMessage } from './handledError';
import { RevisionList, RevisionPicker } from './RevisionList';
import { formatRevisionDate, revisionName } from './revisionListModel';
import { RevisionDiffView } from './RevisionDiffView';
import { useSnapshotDiff } from './useSnapshotDiff';
import { DocumentHistoryHeader } from './DocumentHistoryHeader';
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
  // The base the user picked in the list; null compares with the previous revision.
  const [baseChoiceId, setBaseChoiceId] = useState<string | null>(null);
  const [baseRevision, setBaseRevision] = useState<RevisionSummary | null>(null);
  const [baseError, setBaseError] = useState<string | null>(null);
  // Bumped by Retry to fetch a base revision that failed to load.
  const [baseAttempt, setBaseAttempt] = useState(0);
  // Revisions do not change once created, so a fetched base is kept for the visit.
  const baseCache = useRef(new Map<string, RevisionSummary>());
  const clipboard = useClipboard();

  // Reset selection and revisions state when project or document changes
  useEffect(() => {
    setSelectedRevisionId(null);
    setHasLoaded(false);
    setBaseChoiceId(null);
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
    // Restore only the revision on screen, never one from a stale response.
    if (!selectedRevision || !currentProject || selectedRevision.id !== selectedRevisionId) return;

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
  const indexById = useMemo(() => new Map(list.map((rev, index) => [rev.id, index])), [list]);
  const getNumber = useCallback(
    (id: string): number | null => {
      const index = indexById.get(id);
      return isTotalKnown && index !== undefined ? totalCount - index : null;
    },
    [indexById, isTotalKnown, totalCount],
  );
  // "130" when the server reports the real total, else how many are loaded.
  const countLabel = isTotalKnown ? `${totalCount}` : `${list.length} loaded`;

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
  const baseId = isComparing ? pickBaseId(list, selectedRevisionId, baseChoiceId) : null;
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
  }, [dispatch, baseId, currentProject, documentKey, baseAttempt]);

  const isSelectedLoaded = !!selectedRevision && selectedRevision.id === selectedRevisionId;
  const snapshotYSON = isSelectedLoaded ? toYSON(selectedRevision.snapshot) : '';
  const canWrap = snapshotYSON.length <= VIRTUALIZE_MIN_LENGTH;

  const baseYSON = useMemo(
    () => (isComparing && baseRevision && baseRevision.id === baseId ? toYSON(baseRevision.snapshot) : null),
    [isComparing, baseRevision, baseId],
  );
  const diffResult = useSnapshotDiff(baseYSON, isComparing && isSelectedLoaded ? snapshotYSON : null);

  // shortName is "Revision 130 · handoff", or the label or the time when the
  // number is not known. describeRevision adds the time for column headers.
  const shortName = (rev: RevisionSummary) => revisionName(rev, getNumber(rev.id), use24HourClock);
  const describeRevision = (rev: RevisionSummary) => {
    const name = shortName(rev);
    const date = formatRevisionDate(rev.createdAt, use24HourClock);
    return name.startsWith(date) ? name : `${name} · ${date}`;
  };

  // Copy and Restore act on the newer side of a comparison; their labels say so.
  const targetName = selectedSummary ? shortName(selectedSummary) : 'this revision';

  const changeRange = baseSummary && selectedSummary ? describeChangeRange(baseSummary, selectedSummary) : null;

  const handleViewChange = (next: HistoryView) => setView(next);

  // The toolbar sticks under the page header and project tabs, which stick
  // too, and the jump bar sticks under the toolbar. Both heights change with
  // the window, so they are measured.
  const pageRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const hasRevisions = list.length > 0;
  useEffect(() => {
    const page = pageRef.current;
    const toolbar = toolbarRef.current;
    if (!page || !toolbar) return;
    const update = () => {
      let stuckTop = 0;
      for (const el of document.querySelectorAll<HTMLElement>('.header, .box_tab')) {
        const style = getComputedStyle(el);
        if (style.position !== 'sticky' && style.position !== 'fixed') continue;
        stuckTop = Math.max(stuckTop, (parseFloat(style.top) || 0) + el.offsetHeight);
      }
      if (stuckTop > 0) page.style.setProperty('--history-stuck-top', `${stuckTop}px`);
      page.style.setProperty('--history-toolbar-h', `${toolbar.offsetHeight}px`);
    };
    update();
    window.addEventListener('resize', update);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(toolbar);
    return () => {
      window.removeEventListener('resize', update);
      observer?.disconnect();
    };
  }, [hasRevisions]);

  const renderCompareBody = () => {
    if (!selectedSummary) return null;
    if (!baseId) {
      return (
        <div className="empty_state">
          {hasMore ? (
            <>
              The revision before this one is not loaded yet.{' '}
              <button type="button" className="history_text_link" onClick={loadMoreRevisions} disabled={isLoadingMore}>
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
          Could not load {baseSummary ? shortName(baseSummary) : 'the earlier revision'}: {baseError}.{' '}
          <button type="button" className="history_text_link" onClick={() => setBaseAttempt((n) => n + 1)}>
            Retry
          </button>
        </div>
      );
    }
    if (status === 'failed' && !isSelectedLoaded) {
      return (
        <div className="empty_state" role="alert">
          Could not load {shortName(selectedSummary)}.{' '}
          <button type="button" className="history_text_link" onClick={() => handleRevisionClick(selectedSummary.id)}>
            Retry
          </button>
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

  // Side by side always wraps, since each column is half the width; very
  // large snapshots render one line per row and cannot wrap.
  const wrapTitle =
    view === 'split'
      ? 'Side by side always wraps long lines'
      : isComparing || canWrap
        ? undefined
        : 'Large snapshots show one line per row, so lines cannot wrap';

  const listProps = {
    revisions: list,
    selectedId: selectedRevisionId,
    baseId,
    showBase: isComparing,
    getNumber,
    onSelect: handleRevisionClick,
    onBaseChange: setBaseChoiceId,
    hasMore,
    isLoadingMore,
    onLoadOlder: loadMoreRevisions,
    countLabel,
    use24HourClock,
  };

  const renderTitle = () => {
    if (!selectedSummary) return null;
    if (isComparing && baseSummary) {
      return (
        <>
          <strong className="history_title_name">
            {shortName(baseSummary)} → {shortName(selectedSummary)}
          </strong>
          {changeRange && (
            <span className="history_title_meta">
              {changeRange.text}
              {changeRange.canList && (
                <Link
                  to={`../changes?from=${baseSummary.serverSeq}&epoch=${baseSummary.epoch}`}
                  relative="path"
                  className="history_text_link"
                >
                  View changes after {shortName(baseSummary)}
                </Link>
              )}
            </span>
          )}
        </>
      );
    }
    return (
      <>
        <strong className="history_title_name">{shortName(selectedSummary)}</strong>
        <span className="history_title_meta">
          {formatRevisionDate(selectedSummary.createdAt, use24HourClock)}
          {selectedSummary.description && (
            <span className="revision_description" title={selectedSummary.description}>
              {selectedSummary.description}
            </span>
          )}
          {selectedSummary.serverSeq > 0 && (
            <Link
              to={`../changes?from=${selectedSummary.serverSeq}&epoch=${selectedSummary.epoch}`}
              relative="path"
              className="history_text_link"
            >
              View changes after this revision
            </Link>
          )}
        </span>
      </>
    );
  };

  return (
    <div className="detail_content history_page" ref={pageRef}>
      <DocumentHistoryHeader documentKey={documentKey} current="revisions" />

      {!hasRevisions ? (
        <p className="no_revisions" role="status">
          {hasLoaded ? 'This document has no saved revisions yet.' : 'Loading revisions…'}
        </p>
      ) : (
        <div className="history_layout">
          <section className="revision_detail" aria-label="Revision">
            <RevisionPicker {...listProps} />
            <div className="codeblock_header" ref={toolbarRef}>
              <div className="box_left history_title">{renderTitle()}</div>
              <div className="box_right">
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
                <Button
                  color="toggle"
                  size="sm"
                  isActive={view === 'split' || (wrapLines && (isComparing || canWrap))}
                  disabled={view === 'split' || (!isComparing && !canWrap)}
                  title={wrapTitle}
                  onClick={() => setWrapLines((prev) => !prev)}
                >
                  Wrap lines
                </Button>
                <Button
                  onClick={() => clipboard.copy(snapshotYSON)}
                  disabled={!isSelectedLoaded}
                  icon={clipboard.copied ? <Icon type="check" /> : <Icon type="copy" />}
                  color="toggle"
                  outline
                  title={clipboard.copied ? 'Copied!' : `Copy the snapshot of ${targetName}`}
                  aria-label={clipboard.copied ? 'Snapshot copied' : `Copy the snapshot of ${targetName}`}
                />
                <Button
                  onClick={handleRestoreClick}
                  icon={<Icon type="repeat" />}
                  outline
                  disabled={selectedIndex === 0 || !isSelectedLoaded}
                  title={selectedIndex === 0 ? 'Already at latest revision' : `Restore the document to ${targetName}`}
                  aria-label={`Restore the document to ${targetName}`}
                />
              </div>
            </div>
            <div className={`codeblock${wrapLines ? ' is_wrap' : ''}`}>
              {status === 'loading' && !isComparing && (
                <div className="loading_overlay">
                  <div className="loading_text">Loading…</div>
                </div>
              )}
              {!selectedRevision ? (
                <div className="empty_state">Select a revision to view</div>
              ) : isComparing ? (
                renderCompareBody()
              ) : status === 'failed' && !isSelectedLoaded && selectedSummary ? (
                <div className="empty_state" role="alert">
                  Could not load {shortName(selectedSummary)}.{' '}
                  <button
                    type="button"
                    className="history_text_link"
                    onClick={() => handleRevisionClick(selectedSummary.id)}
                  >
                    Retry
                  </button>
                </div>
              ) : (
                // Long lines scroll sideways here, so the page stays the only
                // vertical scroller.
                <div className="history_code_scroll">
                  <CodeBlock.Code code={snapshotYSON} language="json" withLineNumbers />
                </div>
              )}
            </div>
          </section>
          <RevisionList {...listProps} />
        </div>
      )}

      {showRestoreModal && (
        <Modal>
          <Modal.Top>
            <Modal.Title>Restore Document</Modal.Title>
            <Modal.CloseButton onClick={() => !isRestoring && setShowRestoreModal(false)} />
          </Modal.Top>
          <Modal.Content>
            <Modal.Description>
              Are you sure you want to restore this document to {targetName}?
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
    </div>
  );
}
