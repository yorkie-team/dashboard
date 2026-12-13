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

import { KeyboardEvent, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import classNames from 'classnames';
import { RevisionSummary } from 'api';
import { Button, Icon } from 'components';
import {
  blockStates,
  clampTooltipLeft,
  endLabel,
  formatRevisionDate,
  keyTargetIndex,
  rangeClick,
  resolveRange,
  revealScrollLeft,
  revisionAriaLabel,
  revisionTitle,
  stepIndex,
  stepRange,
  StepDirection,
  toChronological,
  tooltipTop,
} from './revisionTimelineModel';

// How long a tooltip stays after the pointer leaves its block, so the pointer
// can reach it (WCAG 1.4.13).
const TOOLTIP_GRACE_MS = 200;

export type RevisionTimelineProps = {
  revisions: Array<RevisionSummary>; // newest first, as loaded; may grow when older pages load
  selectedId: string | null; // the revision shown; the range end in range mode
  compareId: string | null; // marked "compared with": the previous revision in diff views, the range start in range mode
  rangeMode: boolean; // band the revisions between compareId and selectedId
  getNumber: (id: string) => number | null; // "Revision N", null when the total is unknown
  onSelect: (id: string) => void; // normal mode: click, Enter/Space
  onRangeChange: (fromId: string, toId: string) => void; // range mode: fromId older, toId newer
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadOlder: () => void;
  use24HourClock: boolean;
};

// VIEWPORT_MARGIN keeps the tooltip and a revealed block away from the edges.
const VIEWPORT_MARGIN = 8;
const TOOLTIP_GAP = 8;
const REVEAL_MARGIN = 16;
const STEP_BUTTON_STYLE = { minWidth: '32px', minHeight: '32px', padding: '4px 8px' };

// RevisionTimeline shows the loaded revisions as a strip of blocks, oldest on
// the left. It selects one revision, or in range mode picks the two ends of a
// range with two clicks.
export function RevisionTimeline({
  revisions,
  selectedId,
  compareId,
  rangeMode,
  getNumber,
  onSelect,
  onRangeChange,
  hasMore,
  isLoadingMore,
  onLoadOlder,
  use24HourClock,
}: RevisionTimelineProps) {
  const ordered = useMemo(() => toChronological(revisions), [revisions]);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [rovingId, setRovingId] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [focusTipId, setFocusTipId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const blockRefs = useRef(new Map<string, HTMLButtonElement>());
  const baseId = useId();
  const hintId = `${baseId}-hint`;
  const tooltipId = `${baseId}-tooltip`;

  const has = (id: string | null) => id !== null && ordered.some((r) => r.id === id);
  const activePendingId = rangeMode && has(pendingId) ? pendingId : null;
  const tabStopId = has(rovingId) ? rovingId : has(selectedId) ? selectedId : ordered[ordered.length - 1]?.id;
  const tipId = has(hoverId) ? hoverId : has(focusTipId) ? focusTipId : null;
  const tipRevision = tipId !== null ? ordered.find((r) => r.id === tipId) : undefined;
  const states = blockStates(ordered, selectedId, compareId, rangeMode, activePendingId);

  useEffect(() => {
    if (!rangeMode) setPendingId(null);
  }, [rangeMode]);

  // The pointer can move from a block onto its tooltip to read a long
  // description: hiding waits a moment and is cancelled on the tooltip.
  const hideTimer = useRef<number | null>(null);
  const cancelHide = () => {
    if (hideTimer.current === null) return;
    window.clearTimeout(hideTimer.current);
    hideTimer.current = null;
  };
  const scheduleHide = () => {
    cancelHide();
    hideTimer.current = window.setTimeout(() => {
      hideTimer.current = null;
      setHoverId(null);
    }, TOOLTIP_GRACE_MS);
  };
  useEffect(() => cancelHide, []);

  // Escape dismisses the tooltip wherever focus is, as it does a pending start.
  useEffect(() => {
    if (tipId === null) return;
    const dismiss = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      cancelHide();
      setHoverId(null);
      setFocusTipId(null);
    };
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [tipId]);

  // Escape cancels a pending start wherever focus is: Safari does not focus a
  // button on click, so the key may not reach the strip.
  useEffect(() => {
    if (activePendingId === null) return;
    const cancel = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setPendingId(null);
    };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [activePendingId]);

  useEffect(() => {
    setRovingId(selectedId);
  }, [selectedId]);

  const reveal = useCallback((el: HTMLElement | undefined) => {
    const container = scrollRef.current;
    if (!container || !el) return;
    const containerRect = container.getBoundingClientRect();
    const rect = el.getBoundingClientRect();
    const itemLeft = rect.left - containerRect.left + container.scrollLeft;
    container.scrollLeft = revealScrollLeft(
      container.scrollLeft,
      container.clientWidth,
      itemLeft,
      rect.width,
      REVEAL_MARGIN,
    );
  }, []);

  // Keep the shown revision in view, also after older pages load on the left.
  useLayoutEffect(() => {
    if (selectedId !== null) reveal(blockRefs.current.get(selectedId));
  }, [selectedId, ordered.length, reveal]);

  // The tooltip lives in a portal with position: fixed so that overflow on the
  // strip or the page does not clip it. It sits below the block so it does not
  // cover the controls above the strip, or above it when there is no room
  // below, and stays inside the viewport horizontally.
  const placeTooltip = useCallback(() => {
    const tip = tooltipRef.current;
    const anchor = tipId !== null ? blockRefs.current.get(tipId) : undefined;
    if (!tip || !anchor) return;
    const rect = anchor.getBoundingClientRect();
    const left = clampTooltipLeft(rect.left + rect.width / 2, tip.offsetWidth, window.innerWidth, VIEWPORT_MARGIN);
    const top = tooltipTop(rect.top, rect.bottom, tip.offsetHeight, window.innerHeight, TOOLTIP_GAP, VIEWPORT_MARGIN);
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
    tip.style.visibility = 'visible';
  }, [tipId]);

  useLayoutEffect(() => {
    placeTooltip();
  }, [placeTooltip, ordered]);

  useEffect(() => {
    if (tipId === null) return;
    window.addEventListener('scroll', placeTooltip, true);
    window.addEventListener('resize', placeTooltip);
    return () => {
      window.removeEventListener('scroll', placeTooltip, true);
      window.removeEventListener('resize', placeTooltip);
    };
  }, [tipId, placeTooltip]);

  if (ordered.length === 0) return null;

  const focusBlock = (index: number) => {
    const id = ordered[index].id;
    const el = blockRefs.current.get(id);
    setRovingId(id);
    if (!el) return;
    el.focus({ preventScroll: true });
    reveal(el);
  };

  const handleClick = (id: string) => {
    setRovingId(id);
    if (!rangeMode) {
      onSelect(id);
      return;
    }
    const result = rangeClick(ordered, activePendingId, id);
    setPendingId(result.pendingId);
    if (result.range) onRangeChange(result.range.fromId, result.range.toId);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      setHoverId(null);
      setFocusTipId(null);
      return;
    }
    const current = Number((e.target as HTMLElement).dataset.index ?? -1);
    const next = keyTargetIndex(e.key, current, ordered.length);
    if (next === null) return;
    e.preventDefault();
    focusBlock(next);
  };

  // Step buttons move the shown revision by one, or in range mode shift the
  // whole range by one. Stepping past the oldest loaded loads older pages.
  const selectedIndex = ordered.findIndex((r) => r.id === selectedId);
  const range = rangeMode ? resolveRange(ordered, compareId, selectedId) : null;
  const canStep = (direction: StepDirection) =>
    rangeMode
      ? range !== null && stepRange(range, ordered.length, direction) !== null
      : stepIndex(selectedIndex, ordered.length, direction) !== null;
  const step = (direction: StepDirection) => {
    setPendingId(null);
    if (!canStep(direction)) {
      if (direction === 'older' && hasMore && !isLoadingMore) onLoadOlder();
      return;
    }
    if (range !== null) {
      const shifted = stepRange(range, ordered.length, direction)!;
      onRangeChange(ordered[shifted.fromIndex].id, ordered[shifted.toIndex].id);
      return;
    }
    onSelect(ordered[stepIndex(selectedIndex, ordered.length, direction)!].id);
  };
  const olderDisabled = (rangeMode && range === null) || (!canStep('older') && (!hasMore || isLoadingMore));

  const oldest = ordered[0];
  const latest = ordered[ordered.length - 1];
  const dateOf = (r: RevisionSummary) => formatRevisionDate(r.createdAt, use24HourClock);

  return (
    <div className={classNames('revision_timeline', { is_range: rangeMode })}>
      <div className="revision_timeline_ends">
        <span className="revision_timeline_end">
          {ordered.length > 1 && (
            <span className="revision_timeline_end_text">
              {endLabel('oldest', hasMore, oldest.label, dateOf(oldest))}
            </span>
          )}
          {hasMore && (
            <button type="button" className="revision_timeline_load" onClick={onLoadOlder} disabled={isLoadingMore}>
              {isLoadingMore ? 'Loading…' : 'Load older'}
            </button>
          )}
        </span>
        <span className="revision_timeline_end is_latest">
          <span className="revision_timeline_end_text">{endLabel('latest', false, latest.label, dateOf(latest))}</span>
        </span>
      </div>

      <div className="revision_timeline_row">
        <Button
          icon={<Icon type="arrowBack" />}
          color="toggle"
          outline
          disabled={olderDisabled}
          onClick={() => step('older')}
          style={STEP_BUTTON_STYLE}
          aria-label={rangeMode ? 'Shift range to older revisions' : 'Older revision'}
        />

        <div className="revision_timeline_scroll" ref={scrollRef}>
          <div
            className={classNames('revision_timeline_blocks', { is_single: ordered.length === 1 })}
            role="group"
            aria-label="Revisions, oldest to newest"
            aria-describedby={rangeMode ? hintId : undefined}
            onKeyDown={handleKeyDown}
          >
            {ordered.map((r, i) => {
              const state = states[i];
              const date = dateOf(r);
              return (
                <button
                  key={r.id}
                  type="button"
                  ref={(el) => {
                    if (el) blockRefs.current.set(r.id, el);
                    else blockRefs.current.delete(r.id);
                  }}
                  data-index={i}
                  className={classNames('revision_timeline_block', {
                    is_selected: state.selected,
                    is_compared: state.compared,
                    is_in_range: state.inRange,
                    is_pending: state.pending,
                  })}
                  tabIndex={r.id === tabStopId ? 0 : -1}
                  aria-label={revisionAriaLabel(r.label, getNumber(r.id), date, state, rangeMode)}
                  aria-current={state.selected ? 'true' : undefined}
                  aria-pressed={rangeMode ? state.selected || state.compared || state.pending : undefined}
                  aria-describedby={tipId === r.id && r.description ? tooltipId : undefined}
                  onClick={() => handleClick(r.id)}
                  onPointerEnter={(e) => {
                    if (e.pointerType !== 'mouse') return;
                    cancelHide();
                    setHoverId(r.id);
                  }}
                  onPointerLeave={scheduleHide}
                  onFocus={(e) => {
                    setRovingId(r.id);
                    setFocusTipId(e.currentTarget.matches(':focus-visible') ? r.id : null);
                  }}
                  onBlur={() => setFocusTipId(null)}
                />
              );
            })}
          </div>
        </div>

        <Button
          icon={<Icon type="arrowBack" />}
          color="toggle"
          outline
          disabled={!canStep('newer')}
          onClick={() => step('newer')}
          style={{ ...STEP_BUTTON_STYLE, transform: 'rotate(180deg)' }}
          aria-label={rangeMode ? 'Shift range to newer revisions' : 'Newer revision'}
        />
      </div>

      {rangeMode && (
        <p className="revision_timeline_hint" id={hintId} aria-live="polite">
          {activePendingId !== null
            ? 'Now click the other end of the range. Press Escape to cancel.'
            : 'Click two revisions to compare. The older one is the base.'}
        </p>
      )}

      {tipRevision &&
        createPortal(
          <div
            className="revision_timeline_tooltip"
            id={tooltipId}
            role="tooltip"
            ref={tooltipRef}
            onPointerEnter={cancelHide}
            onPointerLeave={scheduleHide}
          >
            <p className="revision_timeline_tooltip_title">
              {revisionTitle(tipRevision.label, getNumber(tipRevision.id))}
            </p>
            <p className="revision_timeline_tooltip_date">{dateOf(tipRevision)}</p>
            {tipRevision.description && <p className="revision_timeline_tooltip_desc">{tipRevision.description}</p>}
          </div>,
          document.body,
        )}
    </div>
  );
}
