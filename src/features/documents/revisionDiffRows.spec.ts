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

import { describe, it, expect } from 'vitest';
import { DiffHunk, DiffLine, SideBySideRow } from './revisionDiff';
import {
  capNote,
  capRows,
  chipLabel,
  foldLabel,
  foldUnchanged,
  hunkStartRows,
  openFolds,
  isSideBySideRowChanged,
  jumpScrollTop,
  rowLabel,
  stickyCover,
  summarizeCounts,
  tooLargeMessage,
  wasText,
} from './revisionDiffRows';

// changedAt builds a changed-flags array of length n with the given indexes set.
function changedAt(n: number, ...indexes: Array<number>): Array<boolean> {
  return Array.from({ length: n }, (_, i) => indexes.includes(i));
}

describe('foldUnchanged', () => {
  it('keeps three lines of context around a change and folds the rest', () => {
    expect(foldUnchanged(changedAt(20, 10))).toEqual([
      { type: 'fold', start: 0, end: 7 },
      { type: 'rows', start: 7, end: 14 },
      { type: 'fold', start: 14, end: 20 },
    ]);
  });

  it('keeps context on both sides of a fold between two hunks', () => {
    expect(foldUnchanged(changedAt(20, 2, 17))).toEqual([
      { type: 'rows', start: 0, end: 6 },
      { type: 'fold', start: 6, end: 14 },
      { type: 'rows', start: 14, end: 20 },
    ]);
  });

  it('does not fold a gap too short to save a row', () => {
    // Between 2 and 10 lie 7 unchanged rows: 3 + 3 context leaves 1.
    expect(foldUnchanged(changedAt(13, 2, 10))).toEqual([{ type: 'rows', start: 0, end: 13 }]);
    // One more leaves 2, which folds.
    expect(foldUnchanged(changedAt(14, 2, 11))).toEqual([
      { type: 'rows', start: 0, end: 6 },
      { type: 'fold', start: 6, end: 8 },
      { type: 'rows', start: 8, end: 14 },
    ]);
  });

  it('folds everything when nothing changed and nothing when everything did', () => {
    expect(foldUnchanged(changedAt(5))).toEqual([{ type: 'fold', start: 0, end: 5 }]);
    expect(foldUnchanged([true, true])).toEqual([{ type: 'rows', start: 0, end: 2 }]);
    expect(foldUnchanged([])).toEqual([]);
  });
});

describe('side-by-side rows', () => {
  const same = (n: number): SideBySideRow => ({
    left: { number: n, text: 'x', kind: 'same' },
    right: { number: n, text: 'x', kind: 'same' },
    lineIndex: n - 1,
  });
  const rows: Array<SideBySideRow> = [
    same(1),
    { left: { number: 2, text: '"a": 1,', kind: 'removed' }, right: null, lineIndex: 1 },
    {
      left: { number: 3, text: '"b": 1', kind: 'changed' },
      right: { number: 2, text: '"b": 2', kind: 'changed' },
      lineIndex: 2,
    },
    { left: null, right: { number: 3, text: '"c": 3', kind: 'added' }, lineIndex: 3 },
  ];

  it('treats a gap on either side as a change', () => {
    expect(rows.map(isSideBySideRowChanged)).toEqual([false, true, true, true]);
  });

  it('maps each hunk to its first row', () => {
    const hunks: Array<DiffHunk> = [
      { kind: 'removed', start: 1, end: 2, label: 'old 2' },
      { kind: 'changed', start: 2, end: 3, label: '2' },
      { kind: 'added', start: 3, end: 4, label: '3' },
    ];
    expect([...hunkStartRows(rows, hunks)]).toEqual([
      [1, 0],
      [2, 1],
      [3, 2],
    ]);
  });
});

describe('wasText', () => {
  it('drops the key both lines share, the indentation and a trailing comma', () => {
    expect(wasText('  "title": "Q4 planning notes",', '  "title": "Q4 planning",')).toEqual('"Q4 planning notes"');
    expect(wasText('    "summary": "",', '    "summary": "Three goals",')).toEqual('""');
  });

  it('keeps the key when it differs and handles bare values', () => {
    expect(wasText('  "a": 1', '  "b": 1')).toEqual('"a": 1');
    expect(wasText('    42,', '    43,')).toEqual('42');
  });

  it('does not mistake a colon inside a string for a key', () => {
    expect(wasText('  "time 10:30",', '  "time 11:00",')).toEqual('"time 10:30"');
  });
});

describe('labels', () => {
  it('summarizes counts and omits zero parts', () => {
    expect(summarizeCounts({ removed: 1, changed: 3, added: 5 })).toEqual('Lines: 1 removed · 3 changed · 5 added');
    expect(summarizeCounts({ removed: 0, changed: 0, added: 1 })).toEqual('Lines: 1 added');
    expect(summarizeCounts({ removed: 2, changed: 0, added: 0 })).toEqual('Lines: 2 removed');
    expect(summarizeCounts({ removed: 0, changed: 0, added: 0 })).toEqual('');
  });

  it('reads en dash ranges as several lines', () => {
    expect(chipLabel({ kind: 'added', start: 1, end: 3, label: '2\u20133' })).toEqual('Jump to added lines 2\u20133');
    expect(chipLabel({ kind: 'removed', start: 1, end: 3, label: 'old 4\u20135' })).toEqual(
      'Jump to removed lines 4\u20135 of the old revision',
    );
  });

  it('names jump chips with the kind and range', () => {
    expect(chipLabel({ kind: 'changed', start: 1, end: 3, label: '2-3' })).toEqual('Jump to changed lines 2-3');
    expect(chipLabel({ kind: 'added', start: 4, end: 5, label: '18' })).toEqual('Jump to added line 18');
    expect(chipLabel({ kind: 'removed', start: 1, end: 2, label: 'old 2' })).toEqual(
      'Jump to removed line 2 of the old revision',
    );
  });

  it('announces the kind of a changed row and nothing for an unchanged one', () => {
    const line = (kind: DiffLine['kind']): DiffLine => ({ kind, oldNumber: 7, newNumber: 9, text: '' });
    expect(rowLabel(line('removed'))).toEqual('Removed, old line 7: ');
    expect(rowLabel(line('changed'))).toEqual('Changed, line 9: ');
    expect(rowLabel(line('added'))).toEqual('Added, line 9: ');
    expect(rowLabel(line('same'))).toEqual('');
  });

  it('formats fold and too-large messages', () => {
    expect(foldLabel(1240)).toEqual('Show 1,240 unchanged lines');
    expect(tooLargeMessage(25000)).toEqual(
      'This snapshot has 25,000 lines, more than can be compared here. Open each revision in Snapshot view to copy it.',
    );
  });
});

describe('render cap', () => {
  const segments = [
    { type: 'rows' as const, start: 0, end: 4 },
    { type: 'fold' as const, start: 4, end: 10 },
    { type: 'rows' as const, start: 10, end: 16 },
  ];

  it('opens only the expanded folds', () => {
    expect(openFolds(segments, new Set([4]))[1]).toEqual({ type: 'rows', start: 4, end: 10 });
    expect(openFolds(segments, new Set([0]))).toEqual(segments);
  });

  it('keeps everything at or under the limit', () => {
    expect(capRows(segments, 10)).toEqual({ segments, shown: 10, total: 10 });
  });

  it('cuts the segment that crosses the limit and drops the rest', () => {
    expect(capRows(segments, 7)).toEqual({
      segments: [
        { type: 'rows', start: 0, end: 4 },
        { type: 'fold', start: 4, end: 10 },
        { type: 'rows', start: 10, end: 13 },
      ],
      shown: 7,
      total: 10,
    });
    expect(capRows(segments, 4)).toEqual({ segments: [{ type: 'rows', start: 0, end: 4 }], shown: 4, total: 10 });
  });

  it('counts expanded folds as rows', () => {
    expect(capRows(openFolds(segments, new Set([4])), 3000).total).toEqual(16);
    expect(capNote(3000, 12345)).toEqual('Showing the first 3,000 of 12,345 rows.');
  });
});

describe('jump scroll target', () => {
  it('adds the resolved sticky top to the bar and header heights', () => {
    expect(stickyCover('112px', 37, 29)).toEqual(178);
    expect(stickyCover('-8px', 37, 0)).toEqual(29);
    expect(stickyCover('auto', 37, 0)).toEqual(37);
  });

  it('lands the row below the sticky chrome with context', () => {
    // Window: row 900px down the viewport, page scrolled 1000px, 178px covered, 48px context.
    expect(jumpScrollTop(1000, 900, 0, 178, 48)).toEqual(1674);
    // Element scroller whose top edge sits 200px down the viewport.
    expect(jumpScrollTop(300, 650, 200, 37, 48)).toEqual(665);
  });

  it('never scrolls above the top', () => {
    expect(jumpScrollTop(0, 100, 0, 178, 48)).toEqual(0);
  });
});
