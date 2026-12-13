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

// Pure helpers for RevisionDiffView: folding, labels and summary text.

import { DiffHunk, DiffLine, DiffLineKind, RevisionDiff, SideBySideRow } from './revisionDiff';

// Unchanged lines kept around each hunk.
export const FOLD_CONTEXT = 3;
// A fold that hides a single line saves nothing, so fold only from two.
export const MIN_FOLDED_LINES = 2;

export type ChangeKind = Exclude<DiffLineKind, 'same'>;

export const KIND_GLYPH: Record<ChangeKind, string> = { removed: '−', changed: '~', added: '+' };
export const KIND_NAME: Record<ChangeKind, string> = { removed: 'Removed', changed: 'Changed', added: 'Added' };

// A run of rows to render, or a run of unchanged rows collapsed behind a button.
// start and end index the rows: start inclusive, end exclusive.
export type DiffSegment = { type: 'rows' | 'fold'; start: number; end: number };

// foldUnchanged keeps `context` unchanged rows on each side of a changed row
// and collapses longer unchanged runs. `changed[i]` tells whether row i differs.
export function foldUnchanged(
  changed: Array<boolean>,
  context = FOLD_CONTEXT,
  minFolded = MIN_FOLDED_LINES,
): Array<DiffSegment> {
  const segments: Array<DiffSegment> = [];
  const push = (type: DiffSegment['type'], start: number, end: number) => {
    if (start >= end) return;
    const last = segments[segments.length - 1];
    if (last && last.type === type && last.end === start) {
      last.end = end;
      return;
    }
    segments.push({ type, start, end });
  };

  let i = 0;
  while (i < changed.length) {
    if (changed[i]) {
      push('rows', i, i + 1);
      i++;
      continue;
    }
    let end = i;
    while (end < changed.length && !changed[end]) end++;
    const keepHead = i === 0 ? 0 : context;
    const keepTail = end === changed.length ? 0 : context;
    const hidden = end - i - keepHead - keepTail;
    if (hidden >= minFolded) {
      push('rows', i, i + keepHead);
      push('fold', i + keepHead, end - keepTail);
      push('rows', end - keepTail, end);
    } else {
      push('rows', i, end);
    }
    i = end;
  }
  return segments;
}

export function isSideBySideRowChanged(row: SideBySideRow): boolean {
  return row.left?.kind !== 'same' || row.right?.kind !== 'same';
}

// hunkStartRows maps the first side-by-side row of each hunk to the hunk index.
export function hunkStartRows(rows: Array<SideBySideRow>, hunks: Array<DiffHunk>): Map<number, number> {
  const starts = new Map<number, number>();
  hunks.forEach((hunk, hunkIndex) => {
    const rowIndex = rows.findIndex((row) => row.lineIndex >= hunk.start && row.lineIndex < hunk.end);
    if (rowIndex >= 0 && !starts.has(rowIndex)) starts.set(rowIndex, hunkIndex);
  });
  return starts;
}

const KEY_PREFIX = /^\s*("(?:\\.|[^\\"])*"\s*:\s*)/;

// wasText is the old value of a changed line as shown after the new one:
// without indentation, a trailing comma, or the key both lines share.
export function wasText(oldText: string, newText: string): string {
  let text = oldText.trim();
  const oldKey = oldText.match(KEY_PREFIX);
  const newKey = newText.match(KEY_PREFIX);
  if (oldKey && newKey && oldKey[1].replace(/\s+$/, '') === newKey[1].replace(/\s+$/, '')) {
    text = oldText.slice(oldKey[0].length).trim();
  }
  return text.replace(/,$/, '');
}

// summarizeCounts reads "Lines: 1 removed · 3 changed · 5 added", skipping
// zeros. It names lines up front so it does not read as a count of the
// document's changes, which the header reports.
export function summarizeCounts(counts: RevisionDiff['counts']): string {
  const parts = (['removed', 'changed', 'added'] as const).filter((kind) => counts[kind] > 0);
  if (parts.length === 0) return '';
  return `Lines: ${parts.map((kind) => `${counts[kind]} ${kind}`).join(' · ')}`;
}

// chipLabel is the accessible name of a jump chip, e.g. "Jump to changed lines 2-3".
export function chipLabel(hunk: DiffHunk): string {
  const isOld = hunk.label.startsWith('old ');
  const range = isOld ? hunk.label.slice(4) : hunk.label;
  const noun = /[-\u2013]/.test(range) ? 'lines' : 'line';
  return `Jump to ${hunk.kind} ${noun} ${range}${isOld ? ' of the old revision' : ''}`;
}

// rowLabel is the visually hidden prefix that announces a changed row.
export function rowLabel(line: DiffLine): string {
  if (line.kind === 'same') return '';
  if (line.kind === 'removed') return `${KIND_NAME.removed}, old line ${line.oldNumber}: `;
  return `${KIND_NAME[line.kind]}, line ${line.newNumber}: `;
}

export function sideLabel(kind: DiffLineKind, side: 'old' | 'new', number: number): string {
  if (kind === 'same') return '';
  return `${KIND_NAME[kind]}, ${side} line ${number}: `;
}

export function foldLabel(count: number): string {
  return `Show ${count.toLocaleString('en-US')} unchanged ${count === 1 ? 'line' : 'lines'}`;
}

export function tooLargeMessage(lineCount: number): string {
  return (
    `This snapshot has ${lineCount.toLocaleString('en-US')} lines, more than can be compared here. ` +
    'Open each revision in Snapshot view to copy it.'
  );
}

// Above this many rendered rows (after folding) the view stops and offers "Show all".
export const MAX_RENDERED_ROWS = 3000;

// openFolds turns the folds the user expanded into plain row segments.
export function openFolds(segments: Array<DiffSegment>, expanded: Set<number>): Array<DiffSegment> {
  return segments.map((segment) =>
    segment.type === 'fold' && expanded.has(segment.start) ? { ...segment, type: 'rows' } : segment,
  );
}

// capRows keeps segments until `limit` rows are rendered and cuts the rest.
// total counts every row the segments would render; fold buttons do not count.
export function capRows(
  segments: Array<DiffSegment>,
  limit = MAX_RENDERED_ROWS,
): { segments: Array<DiffSegment>; shown: number; total: number } {
  const total = segments.reduce((sum, s) => sum + (s.type === 'rows' ? s.end - s.start : 0), 0);
  if (total <= limit) return { segments, shown: total, total };
  const kept: Array<DiffSegment> = [];
  let shown = 0;
  for (const segment of segments) {
    if (shown === limit) break;
    if (segment.type === 'fold') {
      kept.push(segment);
      continue;
    }
    const take = Math.min(segment.end - segment.start, limit - shown);
    kept.push({ type: 'rows', start: segment.start, end: segment.start + take });
    shown += take;
  }
  return { segments: kept, shown, total };
}

export function capNote(shown: number, total: number): string {
  return `Showing the first ${shown.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} rows.`;
}

// stickyCover is how far the stuck jump bar (and split header) reach down from
// the top of the scroller: the bar's resolved `top` plus both heights. A `top`
// that does not resolve to pixels counts as 0.
export function stickyCover(top: string, barHeight: number, headerHeight: number): number {
  const offset = Number.parseFloat(top);
  return (Number.isFinite(offset) ? offset : 0) + barHeight + headerHeight;
}

// jumpScrollTop is the scroll offset that lands a row `context` pixels below
// the sticky chrome. `rowTop` and `viewportTop` are client coordinates of the
// row and of the scroller's top edge (0 for the window).
export function jumpScrollTop(
  scrollTop: number,
  rowTop: number,
  viewportTop: number,
  covered: number,
  context: number,
): number {
  return Math.max(0, Math.round(scrollTop + rowTop - viewportTop - covered - context));
}
