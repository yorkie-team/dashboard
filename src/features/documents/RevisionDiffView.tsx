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

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { CodeLine } from 'components/CodeBlock/CodeBlock';
import {
  DiffHunk,
  DiffLine,
  DiffLineKind,
  DiffResult,
  RevisionDiff,
  SideBySideCell,
  SideBySideRow,
  toSideBySide,
} from './revisionDiff';
import {
  ChangeKind,
  DiffSegment,
  KIND_GLYPH,
  MAX_RENDERED_ROWS,
  capNote,
  capRows,
  chipLabel,
  foldLabel,
  foldUnchanged,
  hunkStartRows,
  isSideBySideRowChanged,
  jumpScrollTop,
  openFolds,
  rowLabel,
  sideLabel,
  stickyCover,
  summarizeCounts,
  tooLargeMessage,
  wasText,
} from './revisionDiffRows';

export type RevisionDiffViewProps = {
  result: DiffResult | null; // null while either snapshot is loading
  layout: 'unified' | 'split';
  oldLabel: string; // e.g. "Revision 7 · title · Dec 12, 11:02 PM"
  newLabel: string;
  wrapLines: boolean; // split always wraps: a stuck header cannot scroll sideways with its columns
};

// Chips past this many collapse into "+N more"; folds keep the body short anyway.
const MAX_CHIPS = 40;
// How long a hunk stays emphasized after a jump.
const EMPHASIS_MS = 1200;
// Unchanged lines left visible above a hunk after a jump.
const JUMP_CONTEXT_PX = 2 * 24;

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

// getScrollParent finds the nearest ancestor that actually scrolls; one with
// overflow: auto that fits its content is skipped.
// The body's overflow passes to the viewport, so reaching it means the window scrolls.
function getScrollParent(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    if (node.scrollHeight > node.clientHeight && /(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
  }
  return null;
}

function isChange(kind: DiffLineKind | undefined): kind is ChangeKind {
  return kind === 'removed' || kind === 'changed' || kind === 'added';
}

const Code = React.memo(function Code({ text }: { text: string }) {
  return (
    <pre className="prism-code language-json">
      <CodeLine line={text} language="json" />
    </pre>
  );
});

function Glyph({ kind }: { kind: DiffLineKind | undefined }) {
  return (
    <span className="rd_glyph" aria-hidden="true">
      {isChange(kind) ? KIND_GLYPH[kind] : ''}
    </span>
  );
}

const NO_FOLDS: Set<number> = new Set();

// useKeyedState keeps a value only while `source` stays the same, so expanded
// folds and "Show all" reset when a new diff arrives.
function useKeyedState<T>(source: unknown, initial: T): [T, (value: T) => void] {
  const [state, setState] = useState<{ source: unknown; value: T }>({ source, value: initial });
  const value = state.source === source ? state.value : initial;
  const set = useCallback((next: T) => setState({ source, value: next }), [source]);
  return [value, set];
}

function FoldButton({ segment, onExpand }: { segment: DiffSegment; onExpand: (segment: DiffSegment) => void }) {
  return (
    <div role="listitem" className="rd_fold">
      <button type="button" className="rd_fold_button" onClick={() => onExpand(segment)}>
        <span className="rd_fold_label">{foldLabel(segment.end - segment.start)}</span>
      </button>
    </div>
  );
}

function CapNote({ shown, total, onShowAll }: { shown: number; total: number; onShowAll: () => void }) {
  return (
    <div role="listitem" className="rd_cap">
      <span className="rd_cap_label">
        {capNote(shown, total)}{' '}
        <button type="button" className="rd_cap_button" onClick={onShowAll}>
          Show all
        </button>
      </span>
    </div>
  );
}

type Emphasis = { hunk: DiffHunk; token: number } | null;

function emphasisClass(emphasis: Emphasis, lineIndex: number): string {
  if (!emphasis) return '';
  const { start, end } = emphasis.hunk;
  if (lineIndex < start || lineIndex >= end) return '';
  return ` is_emphasized${lineIndex === start ? ' is_emphasized_first' : ''}${
    lineIndex === end - 1 ? ' is_emphasized_last' : ''
  }`;
}

type RowProps = { index: number; hunkIndex: number | undefined; emphasis: Emphasis };

function UnifiedRow({ line, index, hunkIndex, emphasis }: RowProps & { line: DiffLine }) {
  return (
    <div
      role="listitem"
      className={`rd_row is_${line.kind}${emphasisClass(emphasis, index)}`}
      data-row={index}
      data-hunk={hunkIndex}
      tabIndex={-1}
    >
      <span className="rd_num" aria-hidden="true">
        {line.oldNumber ?? ''}
      </span>
      <span className="rd_num" aria-hidden="true">
        {line.newNumber ?? ''}
      </span>
      <Glyph kind={line.kind} />
      <div className="rd_code">
        {line.kind !== 'same' && <span className="blind rd_sr">{rowLabel(line)}</span>}
        <Code text={line.text} />
        {line.kind === 'changed' && line.oldText !== undefined && (
          <span className="rd_was">was {wasText(line.oldText, line.text)}</span>
        )}
      </div>
    </div>
  );
}

function SideCell({ cell, side, duplicate }: { cell: SideBySideCell | null; side: 'old' | 'new'; duplicate: boolean }) {
  if (!cell) return <div className="rd_side is_gap" aria-hidden="true" />;
  return (
    <div className={`rd_side is_${cell.kind}`} aria-hidden={duplicate || undefined}>
      <span className="rd_num" aria-hidden="true">
        {cell.number}
      </span>
      <Glyph kind={cell.kind} />
      <div className="rd_code">
        {cell.kind !== 'same' && <span className="blind rd_sr">{sideLabel(cell.kind, side, cell.number)}</span>}
        <Code text={cell.text} />
      </div>
    </div>
  );
}

function SplitRow({ row, index, hunkIndex, emphasis }: RowProps & { row: SideBySideRow }) {
  return (
    <div
      role="listitem"
      className={`rd_row${emphasisClass(emphasis, row.lineIndex)}`}
      data-row={index}
      data-hunk={hunkIndex}
      tabIndex={-1}
    >
      <SideCell cell={row.left} side="old" duplicate={false} />
      <SideCell cell={row.right} side="new" duplicate={!isSideBySideRowChanged(row)} />
    </div>
  );
}

function DiffBody({
  diff,
  layout,
  emphasis,
  listLabel,
  oldLabel,
  newLabel,
  showAll,
  onShowAll,
}: {
  diff: RevisionDiff;
  layout: 'unified' | 'split';
  emphasis: Emphasis;
  listLabel: string;
  oldLabel: string;
  newLabel: string;
  showAll: boolean;
  onShowAll: () => void;
}) {
  const { lines, hunks } = diff;
  const rows = useMemo(() => (layout === 'split' ? toSideBySide(lines) : null), [layout, lines]);
  const changed = useMemo(
    () => (rows ? rows.map(isSideBySideRowChanged) : lines.map((line) => line.kind !== 'same')),
    [rows, lines],
  );
  const folded = useMemo(() => foldUnchanged(changed), [changed]);
  const hunkStarts = useMemo(
    () => (rows ? hunkStartRows(rows, hunks) : new Map(hunks.map((hunk, i) => [hunk.start, i]))),
    [rows, hunks],
  );
  const [expanded, setExpanded] = useKeyedState(changed, NO_FOLDS);
  const { segments, shown, total } = useMemo(
    () => capRows(openFolds(folded, expanded), showAll ? Infinity : MAX_RENDERED_ROWS),
    [folded, expanded, showAll],
  );
  const listRef = useRef<HTMLDivElement>(null);

  const onExpand = (segment: DiffSegment) => {
    setExpanded(new Set(expanded).add(segment.start));
    requestAnimationFrame(() => {
      listRef.current?.querySelector<HTMLElement>(`[data-row="${segment.start}"]`)?.focus({ preventScroll: true });
    });
  };

  const items = segments.map((segment) => {
    if (segment.type === 'fold') {
      return <FoldButton key={`f${segment.start}`} segment={segment} onExpand={onExpand} />;
    }
    return Array.from({ length: segment.end - segment.start }, (_, k) => {
      const i = segment.start + k;
      const props = { index: i, hunkIndex: hunkStarts.get(i), emphasis };
      return rows ? <SplitRow key={i} row={rows[i]} {...props} /> : <UnifiedRow key={i} line={lines[i]} {...props} />;
    });
  });

  const list = (
    <div ref={listRef} role="list" aria-label={listLabel} className={rows ? 'rd_split_list' : 'rd_body is_unified'}>
      {items}
      {shown < total && <CapNote shown={shown} total={total} onShowAll={onShowAll} />}
    </div>
  );
  if (!rows) return list;
  return (
    <div className="rd_body is_split">
      <div className="rd_split_header">
        <div className="rd_split_label">{oldLabel}</div>
        <div className="rd_split_label">{newLabel}</div>
      </div>
      {list}
    </div>
  );
}

export function RevisionDiffView({ result, layout, oldLabel, newLabel, wrapLines }: RevisionDiffViewProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [emphasis, setEmphasis] = useState<Emphasis>(null);
  const [showAll, setShowAll] = useKeyedState(result, false);
  // A jump to a hunk past the render cap waits for "Show all" to render it.
  const pendingJump = useRef<number | null>(null);

  useEffect(() => {
    if (!emphasis) return;
    const timer = window.setTimeout(() => setEmphasis(null), EMPHASIS_MS);
    return () => window.clearTimeout(timer);
  }, [emphasis]);

  // The split header sticks right under the jump bar, whose height depends on how many chips wrap.
  useEffect(() => {
    const bar = barRef.current;
    const root = rootRef.current;
    if (!bar || !root) return;
    const update = () => root.style.setProperty('--rd-bar-height', `${bar.offsetHeight}px`);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [result, layout]);

  const jumpTo = (hunkIndex: number) => {
    const root = rootRef.current;
    const hunk = result && !result.tooLarge ? result.diff.hunks[hunkIndex] : undefined;
    if (!root || !hunk) return;
    const target = root.querySelector<HTMLElement>(`[data-hunk="${hunkIndex}"]`);
    if (!target) {
      if (!showAll) {
        pendingJump.current = hunkIndex;
        setShowAll(true);
      }
      return;
    }
    const behavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth';
    const bar = barRef.current;
    const barHeight = bar?.offsetHeight ?? 0;
    const headerHeight = root.querySelector<HTMLElement>('.rd_split_header')?.offsetHeight ?? 0;
    const parent = getScrollParent(root);
    if (parent) {
      // The page can scroll too: bring the whole code area into view first, so
      // a hunk near its end is not left below the window. The bar sticks at the
      // scroller's padding edge, so only its height covers rows.
      parent.scrollIntoView({ block: 'nearest', behavior });
      const rowTop = target.getBoundingClientRect().top;
      const parentTop = parent.getBoundingClientRect().top;
      const top = jumpScrollTop(parent.scrollTop, rowTop, parentTop, barHeight + headerHeight, JUMP_CONTEXT_PX);
      parent.scrollTo({ top, behavior });
    } else {
      // The window scrolls: the bar sticks at its resolved `top` (under the page
      // header and toolbar), so rows hide behind everything above its bottom edge.
      const covered = stickyCover(bar ? getComputedStyle(bar).top : '0', barHeight, headerHeight);
      const rowTop = target.getBoundingClientRect().top;
      window.scrollTo({ top: jumpScrollTop(window.scrollY, rowTop, 0, covered, JUMP_CONTEXT_PX), behavior });
    }
    // Keyboard and screen-reader users land on the hunk; the scroll above already placed it.
    target.focus({ preventScroll: true });
    setEmphasis({ hunk, token: Date.now() });
  };

  useEffect(() => {
    if (!showAll || pendingJump.current === null) return;
    const hunkIndex = pendingJump.current;
    pendingJump.current = null;
    jumpTo(hunkIndex);
  });

  // Each split column is half as wide, and its sticky header could not follow a sideways scroll.
  const wrap = wrapLines || layout === 'split';
  const className = `revision_diff is_${layout}${wrap ? ' is_wrap' : ''}`;

  if (result === null) {
    return (
      <div className={className}>
        <p className="rd_message is_loading" role="status">
          Loading…
        </p>
      </div>
    );
  }

  if (result.tooLarge) {
    return (
      <div className={className}>
        <p className="rd_message">{tooLargeMessage(result.lineCount)}</p>
      </div>
    );
  }

  const { diff } = result;
  if (diff.hunks.length === 0) {
    return (
      <div className={className}>
        <p className="rd_message">No differences between these revisions.</p>
      </div>
    );
  }

  const chips = diff.hunks.slice(0, MAX_CHIPS);
  const moreChips = diff.hunks.length - chips.length;

  return (
    <div ref={rootRef} className={className}>
      <div ref={barRef} className="rd_jumpbar">
        <span className="rd_jump_title" id={titleId}>
          Jump to
        </span>
        <ul className="rd_chips" aria-labelledby={titleId}>
          {chips.map((hunk, i) => (
            <li key={i}>
              <button
                type="button"
                className={`rd_chip is_${hunk.kind}`}
                aria-label={chipLabel(hunk)}
                onClick={() => jumpTo(i)}
              >
                <span className="rd_glyph" aria-hidden="true">
                  {KIND_GLYPH[hunk.kind]}
                </span>
                {hunk.label}
              </button>
            </li>
          ))}
          {moreChips > 0 && <li className="rd_more">+{moreChips} more</li>}
        </ul>
        <span className="rd_summary">{summarizeCounts(diff.counts)}</span>
      </div>
      {/* Without wrapping, only this box scrolls sideways; the jump bar above stays outside it to keep sticking. */}
      <div className="rd_scroll">
        <DiffBody
          diff={diff}
          layout={layout}
          emphasis={emphasis}
          listLabel={`Differences from ${oldLabel} to ${newLabel}`}
          oldLabel={oldLabel}
          newLabel={newLabel}
          showAll={showAll}
          onShowAll={() => setShowAll(true)}
        />
      </div>
    </div>
  );
}
