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
  toSideBySide,
} from './revisionDiff';
import {
  ChangeKind,
  DiffSegment,
  KIND_GLYPH,
  chipLabel,
  foldLabel,
  foldUnchanged,
  hunkStartRows,
  isSideBySideRowChanged,
  rowLabel,
  sideLabel,
  summarizeCounts,
  tooLargeMessage,
  wasText,
} from './revisionDiffRows';

export type RevisionDiffViewProps = {
  result: DiffResult | null; // null while either snapshot is loading
  layout: 'unified' | 'split';
  oldLabel: string; // e.g. "Revision 7 · title · Dec 12, 11:02 PM"
  newLabel: string;
  wrapLines: boolean;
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

function getScrollParent(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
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

// useExpandedFolds tracks expanded folds by start index, reset whenever the rows change.
function useExpandedFolds(source: unknown) {
  const [state, setState] = useState<{ source: unknown; starts: Set<number> }>({ source, starts: new Set() });
  const starts = state.source === source ? state.starts : new Set<number>();
  const expand = useCallback(
    (start: number) => setState({ source, starts: new Set(starts).add(start) }),
    [source, starts],
  );
  return { starts, expand };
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

type Emphasis = { hunk: DiffHunk; token: number } | null;

function inHunk(emphasis: Emphasis, lineIndex: number): string {
  if (!emphasis) return '';
  const { start, end } = emphasis.hunk;
  if (lineIndex < start || lineIndex >= end) return '';
  return ` is_emphasized${lineIndex === start ? ' is_emphasized_first' : ''}${
    lineIndex === end - 1 ? ' is_emphasized_last' : ''
  }`;
}

function UnifiedBody({ diff, emphasis, listLabel }: { diff: RevisionDiff; emphasis: Emphasis; listLabel: string }) {
  const { lines, hunks } = diff;
  const segments = useMemo(() => foldUnchanged(lines.map((line) => line.kind !== 'same')), [lines]);
  const hunkStarts = useMemo(() => new Map(hunks.map((hunk, i) => [hunk.start, i])), [hunks]);
  const { starts, expand } = useExpandedFolds(lines);
  const bodyRef = useRef<HTMLDivElement>(null);

  const onExpand = (segment: DiffSegment) => {
    expand(segment.start);
    requestAnimationFrame(() => {
      bodyRef.current?.querySelector<HTMLElement>(`[data-row="${segment.start}"]`)?.focus({ preventScroll: true });
    });
  };

  const renderLine = (line: DiffLine, i: number) => (
    <div
      key={i}
      role="listitem"
      className={`rd_row is_${line.kind}${inHunk(emphasis, i)}`}
      data-row={i}
      data-hunk={hunkStarts.get(i)}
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

  return (
    <div ref={bodyRef} role="list" aria-label={listLabel} className="rd_body is_unified">
      {segments.map((segment) =>
        segment.type === 'fold' && !starts.has(segment.start) ? (
          <FoldButton key={`f${segment.start}`} segment={segment} onExpand={onExpand} />
        ) : (
          lines.slice(segment.start, segment.end).map((line, k) => renderLine(line, segment.start + k))
        ),
      )}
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

function SplitBody({
  diff,
  emphasis,
  listLabel,
  oldLabel,
  newLabel,
}: {
  diff: RevisionDiff;
  emphasis: Emphasis;
  listLabel: string;
  oldLabel: string;
  newLabel: string;
}) {
  const rows = useMemo(() => toSideBySide(diff.lines), [diff.lines]);
  const segments = useMemo(() => foldUnchanged(rows.map(isSideBySideRowChanged)), [rows]);
  const hunkStarts = useMemo(() => hunkStartRows(rows, diff.hunks), [rows, diff.hunks]);
  const { starts, expand } = useExpandedFolds(rows);
  const bodyRef = useRef<HTMLDivElement>(null);

  const onExpand = (segment: DiffSegment) => {
    expand(segment.start);
    requestAnimationFrame(() => {
      bodyRef.current?.querySelector<HTMLElement>(`[data-row="${segment.start}"]`)?.focus({ preventScroll: true });
    });
  };

  return (
    <div ref={bodyRef} className="rd_body is_split">
      <div className="rd_split_header">
        <div className="rd_split_label">{oldLabel}</div>
        <div className="rd_split_label">{newLabel}</div>
      </div>
      <div role="list" aria-label={listLabel} className="rd_split_list">
        {segments.map((segment) =>
          segment.type === 'fold' && !starts.has(segment.start) ? (
            <FoldButton key={`f${segment.start}`} segment={segment} onExpand={onExpand} />
          ) : (
            rows.slice(segment.start, segment.end).map((row, k) => {
              const i = segment.start + k;
              const same = !isSideBySideRowChanged(row);
              return (
                <div
                  key={i}
                  role="listitem"
                  className={`rd_row${inHunk(emphasis, row.lineIndex)}`}
                  data-row={i}
                  data-hunk={hunkStarts.get(i)}
                  tabIndex={-1}
                >
                  <SideCell cell={row.left} side="old" duplicate={false} />
                  <SideCell cell={row.right} side="new" duplicate={same} />
                </div>
              );
            })
          ),
        )}
      </div>
    </div>
  );
}

export function RevisionDiffView({ result, layout, oldLabel, newLabel, wrapLines }: RevisionDiffViewProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [emphasis, setEmphasis] = useState<Emphasis>(null);

  useEffect(() => {
    if (!emphasis) return;
    const timer = window.setTimeout(() => setEmphasis(null), EMPHASIS_MS);
    return () => window.clearTimeout(timer);
  }, [emphasis]);

  const jumpTo = (hunk: DiffHunk, hunkIndex: number) => {
    const root = rootRef.current;
    const target = root?.querySelector<HTMLElement>(`[data-hunk="${hunkIndex}"]`);
    if (!root || !target) return;
    const behavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth';
    const parent = getScrollParent(root);
    if (parent) {
      const barHeight = barRef.current?.offsetHeight ?? 0;
      const top =
        target.getBoundingClientRect().top - parent.getBoundingClientRect().top + parent.scrollTop - barHeight;
      parent.scrollTo({ top: Math.max(0, top - JUMP_CONTEXT_PX), behavior });
    } else {
      target.scrollIntoView({ block: 'center', behavior });
    }
    setEmphasis({ hunk, token: Date.now() });
  };

  const className = `revision_diff is_${layout}${wrapLines ? ' is_wrap' : ''}`;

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

  const listLabel = `Differences from ${oldLabel} to ${newLabel}`;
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
                onClick={() => jumpTo(hunk, i)}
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
      {layout === 'split' ? (
        <SplitBody diff={diff} emphasis={emphasis} listLabel={listLabel} oldLabel={oldLabel} newLabel={newLabel} />
      ) : (
        <UnifiedBody diff={diff} emphasis={emphasis} listLabel={listLabel} />
      )}
    </div>
  );
}
