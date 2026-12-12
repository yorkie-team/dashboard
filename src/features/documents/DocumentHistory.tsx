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

import { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { fromUnixTime, format } from 'date-fns';
import { useAppDispatch, useAppSelector } from 'app/hooks';
import { selectPreferences } from 'features/users/usersSlice';
import { selectCurrentProject } from 'features/projects/projectsSlice';
import {
  selectDocumentRevisions,
  listRevisionsAsync,
  getRevisionAsync,
  restoreRevisionAsync,
  resetRevisions,
} from './documentsSlice';
import { Icon, Button, CodeBlock, Modal } from 'components';
import { useClipboard } from 'hooks';
import { formatYSON } from 'utils';
import { getErrorMessage } from './handledError';

// Keep in step with VIRTUALIZE_MIN_LENGTH in CodeBlock.tsx. Above it, the
// snapshot renders one line per row, so lines cannot wrap.
const VIRTUALIZE_MIN_LENGTH = 100 * 1024;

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
  const clipboard = useClipboard();

  // Reset selection and revisions state when project or document changes
  useEffect(() => {
    setSelectedRevisionId(null);
    setHasLoaded(false);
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

  const handleRevisionClick = (revisionId: string) => {
    if (!currentProject) return;

    setSelectedRevisionId(revisionId);
    dispatch(
      getRevisionAsync({
        projectName: currentProject.name,
        documentKey,
        revisionId,
      }),
    );
  };

  const getSnapshotYSON = () => {
    if (!selectedRevision?.snapshot) return '{}';
    try {
      return formatYSON(selectedRevision.snapshot);
    } catch (e) {
      // If formatting fails, return the original
      return selectedRevision.snapshot;
    }
  };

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
  const revisionNumber = isTotalKnown && selectedIndex >= 0 ? totalCount - selectedIndex : null;

  const loadMoreRevisions = () => {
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
  };

  // Auto-load more when slider reaches near the end
  useEffect(() => {
    const threshold = 10; // Load more when within 10 items from the end
    if (selectedIndex >= list.length - threshold && hasMore && !isLoadingMore && selectedIndex >= 0) {
      loadMoreRevisions();
    }
  }, [selectedIndex, list.length, hasMore, isLoadingMore]);

  const snapshotYSON = selectedRevision ? getSnapshotYSON() : '';
  const canWrap = snapshotYSON.length <= VIRTUALIZE_MIN_LENGTH;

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

      {/* Revision Slider */}
      <div className="revision_slider_container">
        <div className="revision_info">
          <div className="revision_title">
            {selectedRevision && (
              <>
                Revision{revisionNumber !== null && ` ${revisionNumber}`}
                {selectedRevision.label && `${revisionNumber !== null ? ' -' : ''} ${selectedRevision.label}`}
                <span className="revision_date">
                  {format(fromUnixTime(selectedRevision.createdAt), `MMM d, ${use24HourClock ? 'HH:mm' : 'h:mm a'}`)}
                </span>
              </>
            )}
          </div>
          <div className="revision_count" aria-live="polite">
            {selectedIndex >= 0 && `${selectedIndex + 1} of ${list.length}`}
            {hasMore &&
              (totalCount > list.length
                ? ` · ${list.length} of ${totalCount} loaded`
                : ` · newest ${list.length} loaded`)}
            {hasMore && (
              <button type="button" className="btn_load_older" onClick={loadMoreRevisions} disabled={isLoadingMore}>
                {isLoadingMore ? 'Loading…' : 'Load older'}
              </button>
            )}
          </div>
        </div>

        {list.length === 0 ? (
          <div className="no_revisions">{hasLoaded ? 'No revisions found' : '\u00a0'}</div>
        ) : (
          <div className="slider_controls">
            <Button
              icon={<Icon type="arrowBack" />}
              color="toggle"
              outline
              disabled={selectedIndex <= 0}
              onClick={() => selectedIndex > 0 && handleRevisionClick(list[selectedIndex - 1].id)}
              style={{ minWidth: '32px', minHeight: '32px', padding: '4px 8px' }}
              aria-label="Newer revision"
            />

            <div className="slider_wrapper">
              <input
                type="range"
                className="revision_slider"
                aria-label="Revision, newest first"
                aria-valuetext={
                  selectedIndex >= 0
                    ? `${list[selectedIndex].label || 'Unlabeled revision'}, ${selectedIndex + 1} of ${list.length}`
                    : undefined
                }
                min="0"
                max={list.length - 1}
                value={selectedIndex >= 0 ? selectedIndex : 0}
                onChange={(e) => {
                  const idx = parseInt(e.target.value);
                  handleRevisionClick(list[idx].id);
                }}
              />
              <div className="slider_labels" aria-hidden="true">
                {list.length > 0 && (
                  <>
                    <span>Newest{list[0].label && ` (${list[0].label})`}</span>
                    {list.length > 1 && (
                      <span>
                        {hasMore ? 'Oldest loaded' : 'Oldest'}
                        {list[list.length - 1].label && ` (${list[list.length - 1].label})`}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>

            <Button
              icon={<Icon type="arrowBack" />}
              color="toggle"
              outline
              disabled={selectedIndex >= list.length - 1}
              onClick={() => selectedIndex < list.length - 1 && handleRevisionClick(list[selectedIndex + 1].id)}
              style={{ minWidth: '32px', minHeight: '32px', padding: '4px 8px', transform: 'rotate(180deg)' }}
              aria-label="Older revision"
            />
          </div>
        )}
      </div>

      {/* Revision Detail */}
      <div className="revision_detail" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        <div className="codeblock_header" style={{ flexShrink: 0 }}>
          <div className="box_left">
            {selectedRevision?.description && (
              <span className="revision_description">{selectedRevision.description}</span>
            )}
          </div>
          <div className="box_right">
            {selectedRevision && (
              <>
                {selectedRevision.serverSeq > 0 && (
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
                  isActive={wrapLines && canWrap}
                  disabled={!canWrap}
                  title={canWrap ? undefined : 'Large snapshots show one line per row, so lines cannot wrap'}
                  onClick={() => setWrapLines((prev) => !prev)}
                >
                  Wrap lines
                </Button>
                <Button
                  onClick={() => clipboard.copy(getSnapshotYSON())}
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
          {status === 'loading' && (
            <div className="loading_overlay">
              <div className="loading_text">Loading...</div>
            </div>
          )}
          {selectedRevision ? (
            <CodeBlock.Code code={snapshotYSON} language="json" withLineNumbers />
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
          /* Holds one line while the revisions load, so the slider below does not move. */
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
          font-size: 12px;
          color: var(--gray-700);
          /* Stay on one line beside a long revision label. */
          flex: none;
          white-space: nowrap;
        }
        
        .loading_more {
          margin-left: 8px;
          font-style: italic;
          color: var(--gray-700);
        }
        
        .no_revisions {
          text-align: center;
          padding: 20px;
          color: var(--gray-700);
        }
        
        .slider_controls {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        
        .slider_wrapper {
          flex: 1;
          position: relative;
        }
        
        .revision_slider {
          width: 100%;
          cursor: pointer;
          accent-color: var(--gray-900);
        }

        .revision_slider:focus-visible {
          outline: 2px solid var(--gray-900);
          outline-offset: 4px;
          border-radius: 4px;
        }
        
        .slider_labels {
          display: flex;
          justify-content: space-between;
          margin-top: 8px;
          font-size: 11px;
          color: var(--gray-700);
        }
        
        .revision_detail .codeblock_header {
          min-height: 48px;
          display: flex;
          justify-content: space-between;
          align-items: center;
        }
        
        .revision_detail .codeblock_header .box_left {
          min-height: 24px;
          display: flex;
          align-items: center;
        }
        
        .revision_detail .codeblock_header .box_right {
          display: flex;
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
