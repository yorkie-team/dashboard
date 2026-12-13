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

import { describe, expect, it } from 'vitest';
import { DiffLine, DiffLineKind, MAX_DIFF_LINES, RevisionDiff, diffSnapshots, toSideBySide } from './revisionDiff';

function diff(oldText: string, newText: string): RevisionDiff {
  const result = diffSnapshots(oldText, newText);
  if (result.tooLarge) throw new Error('unexpected tooLarge');
  return result.diff;
}

// rows renders each line as [kind, oldNumber, newNumber] for compact asserts.
function rows(d: RevisionDiff): Array<[DiffLineKind, number | null, number | null]> {
  return d.lines.map((l: DiffLine) => [l.kind, l.oldNumber, l.newNumber]);
}

const lines = (...xs: Array<string>) => xs.join('\n');

describe('diffSnapshots', () => {
  it('marks identical input as all same with no hunks', () => {
    const text = lines('{', '  "a": 1,', '  "b": 2', '}');
    const d = diff(text, text);
    expect(d.lines.every((l) => l.kind === 'same')).toBe(true);
    expect(rows(d)).toEqual([
      ['same', 1, 1],
      ['same', 2, 2],
      ['same', 3, 3],
      ['same', 4, 4],
    ]);
    expect(d.hunks).toEqual([]);
    expect(d.counts).toEqual({ removed: 0, changed: 0, added: 0 });
  });

  it('adds lines at the end', () => {
    const d = diff(lines('[', '  1,', '  2'), lines('[', '  1,', '  2,', '  3,', '  4'));
    expect(rows(d)).toEqual([
      ['same', 1, 1],
      ['same', 2, 2],
      ['changed', 3, 3],
      ['added', null, 4],
      ['added', null, 5],
    ]);
    expect(d.lines[2]).toMatchObject({ text: '  2,', oldText: '  2' });
    expect(d.hunks).toEqual([
      { kind: 'changed', start: 2, end: 3, label: '3' },
      { kind: 'added', start: 3, end: 5, label: '4–5' },
    ]);
  });

  it('adds a key in the middle', () => {
    const d = diff(lines('{', '  "a": 1,', '  "c": 3', '}'), lines('{', '  "a": 1,', '  "b": 2,', '  "c": 3', '}'));
    expect(rows(d)).toEqual([
      ['same', 1, 1],
      ['same', 2, 2],
      ['added', null, 3],
      ['same', 3, 4],
      ['same', 4, 5],
    ]);
    expect(d.hunks).toEqual([{ kind: 'added', start: 2, end: 3, label: '3' }]);
  });

  it('adds lines at the start', () => {
    const d = diff(lines('"x"', '"y"'), lines('"v"', '"w"', '"x"', '"y"'));
    expect(rows(d)).toEqual([
      ['added', null, 1],
      ['added', null, 2],
      ['same', 1, 3],
      ['same', 2, 4],
    ]);
    expect(d.hunks).toEqual([{ kind: 'added', start: 0, end: 2, label: '1–2' }]);
  });

  it('removes lines', () => {
    const d = diff(
      lines('{', '  "a": 1,', '  "b": 2,', '  "c": 3,', '  "d": 4', '}'),
      lines('{', '  "a": 1,', '  "d": 4', '}'),
    );
    expect(rows(d)).toEqual([
      ['same', 1, 1],
      ['same', 2, 2],
      ['removed', 3, null],
      ['removed', 4, null],
      ['same', 5, 3],
      ['same', 6, 4],
    ]);
    expect(d.lines[2].text).toBe('  "b": 2,');
    expect(d.hunks).toEqual([{ kind: 'removed', start: 2, end: 4, label: 'old 3–4' }]);
    expect(d.counts).toEqual({ removed: 2, changed: 0, added: 0 });
  });

  it('marks a value change on a keyed line as changed', () => {
    const d = diff(
      lines('{', '  "n": Counter(Int(1)),', '  "t": "a"', '}'),
      lines('{', '  "n": Counter(Int(2)),', '  "t": "a"', '}'),
    );
    expect(rows(d)).toEqual([
      ['same', 1, 1],
      ['changed', 2, 2],
      ['same', 3, 3],
      ['same', 4, 4],
    ]);
    expect(d.lines[1]).toEqual({
      kind: 'changed',
      oldNumber: 2,
      newNumber: 2,
      text: '  "n": Counter(Int(2)),',
      oldText: '  "n": Counter(Int(1)),',
    });
  });

  it('treats a trailing-comma-only difference as changed', () => {
    const d = diff(lines('{', '  "a": 1', '}'), lines('{', '  "a": 1,', '  "b": 2', '}'));
    expect(rows(d)).toEqual([
      ['same', 1, 1],
      ['changed', 2, 2],
      ['added', null, 3],
      ['same', 3, 4],
    ]);
    expect(d.lines[1]).toMatchObject({ text: '  "a": 1,', oldText: '  "a": 1' });
  });

  it('handles the mockup: a removed key next to changed keys and an appended section', () => {
    const oldText = lines(
      '{',
      '  "draft": true,',
      '  "sections": [',
      '    {',
      '      "heading": "Goals",',
      '      "summary": ""',
      '    }',
      '  ],',
      '  "title": "Q4 planning notes"',
      '}',
    );
    const newText = lines(
      '{',
      '  "sections": [',
      '    {',
      '      "heading": "Goals",',
      '      "summary": "Ship it"',
      '    },',
      '    {',
      '      "heading": "Launch",',
      '      "summary": "Dec 1"',
      '    }',
      '  ],',
      '  "title": "Q4 planning"',
      '}',
    );
    const d = diff(oldText, newText);
    expect(rows(d)).toEqual([
      ['same', 1, 1],
      ['removed', 2, null],
      ['same', 3, 2],
      ['same', 4, 3],
      ['same', 5, 4],
      ['changed', 6, 5],
      ['changed', 7, 6],
      ['added', null, 7],
      ['added', null, 8],
      ['added', null, 9],
      ['added', null, 10],
      ['same', 8, 11],
      ['changed', 9, 12],
      ['same', 10, 13],
    ]);
    expect(d.lines[5]).toMatchObject({ text: '      "summary": "Ship it"', oldText: '      "summary": ""' });
    expect(d.lines[6]).toMatchObject({ text: '    },', oldText: '    }' });
    expect(d.hunks).toEqual([
      { kind: 'removed', start: 1, end: 2, label: 'old 2' },
      { kind: 'changed', start: 5, end: 7, label: '5–6' },
      { kind: 'added', start: 7, end: 11, label: '7–10' },
      { kind: 'changed', start: 12, end: 13, label: '12' },
    ]);
    expect(d.counts).toEqual({ removed: 1, changed: 3, added: 4 });
  });

  it('removes the middle entry of an array as a balanced block', () => {
    const d = diff(
      lines('[', '  {', '    "h": "A"', '  },', '  {', '    "h": "B"', '  },', '  {', '    "h": "C"', '  }', ']'),
      lines('[', '  {', '    "h": "A"', '  },', '  {', '    "h": "C"', '  }', ']'),
    );
    expect(d.lines.filter((l) => l.kind !== 'same').map((l) => [l.kind, l.text])).toEqual([
      ['removed', '  {'],
      ['removed', '    "h": "B"'],
      ['removed', '  },'],
    ]);
  });

  it('pairs bare values in an array by indentation', () => {
    const d = diff(lines('[', '  1,', '  "two",', '  3', ']'), lines('[', '  1,', '  2,', '  3', ']'));
    expect(rows(d)).toEqual([
      ['same', 1, 1],
      ['same', 2, 2],
      ['changed', 3, 3],
      ['same', 4, 4],
      ['same', 5, 5],
    ]);
    expect(d.lines[2]).toMatchObject({ text: '  2,', oldText: '  "two",' });
  });

  it('keeps a replaced block with different keys as removed + added', () => {
    const d = diff(lines('{', '  "a": 1,', '  "z": 0', '}'), lines('{', '  "b": 1,', '  "z": 0', '}'));
    expect(rows(d)).toEqual([
      ['same', 1, 1],
      ['removed', 2, null],
      ['added', null, 2],
      ['same', 3, 3],
      ['same', 4, 4],
    ]);
    expect(d.hunks.map((h) => h.label)).toEqual(['old 2', '2']);
  });

  it('pairs in order and never across another pair', () => {
    // Removed a, b; added b, a: only one of them can pair in order.
    const d = diff(
      lines('{', '  "a": 1,', '  "b": 2,', '  "z": 0', '}'),
      lines('{', '  "b": 3,', '  "a": 4,', '  "z": 0', '}'),
    );
    const changed = d.lines.filter((l) => l.kind === 'changed');
    expect(changed).toHaveLength(1);
    expect(d.counts).toEqual({ removed: 1, changed: 1, added: 1 });
    const kinds = d.lines.map((l) => l.kind);
    expect(kinds.indexOf('changed')).toBeGreaterThan(0);
  });

  it('does not pair a keyed line with one at another indentation', () => {
    const d = diff(lines('{', '  "a": 1', '}'), lines('{', '    "a": 2', '}'));
    expect(rows(d)).toEqual([
      ['same', 1, 1],
      ['removed', 2, null],
      ['added', null, 2],
      ['same', 3, 3],
    ]);
  });

  it('never pairs different brackets at the same indentation', () => {
    // An object value replaced by an array: `{`/`}` and `[`/`]` stay removed + added.
    const d = diff(lines('{', '  "a": {', '    "x": 1', '  }', '}'), lines('{', '  "a": [', '    1', '  ]', '}'));
    const kinds = d.lines.filter((l) => l.kind !== 'same' && /^\s*[[\]{}]\s*$/.test(l.text)).map((l) => l.kind);
    expect(kinds).not.toContain('changed');
  });

  it('reports tooLarge without diffing', () => {
    const big = Array.from({ length: MAX_DIFF_LINES + 1 }, (_, i) => `  ${i},`).join('\n');
    expect(diffSnapshots(big, '{}')).toEqual({ tooLarge: true, lineCount: MAX_DIFF_LINES + 1 });
    expect(diffSnapshots('{}', big)).toEqual({ tooLarge: true, lineCount: MAX_DIFF_LINES + 1 });
    const atLimit = Array.from({ length: MAX_DIFF_LINES }, (_, i) => `  ${i},`).join('\n');
    expect(diffSnapshots(atLimit, atLimit).tooLarge).toBe(false);
  });

  it('diffs two 5,000-line snapshots quickly', () => {
    const base = ['{'];
    for (let i = 0; i < 1250; i++) {
      base.push(`  "k${String(i).padStart(4, '0')}": {`, `    "n": ${i},`, `    "t": "v${i}"`, '  },');
    }
    base.push('  "z": 0', '}');
    const next = [...base];
    next[next.indexOf('    "n": 2,')] = '    "n": -1,';
    next.splice(next.indexOf('    "t": "v500"'), 1);
    next.splice(next.indexOf('  "k0700": {') + 1, 0, '    "extra": true,');
    next[next.indexOf('    "t": "v900"')] = '    "t": "changed"';
    const started = performance.now();
    const d = diff(base.join('\n'), next.join('\n'));
    const elapsed = performance.now() - started;
    expect(base.length).toBeGreaterThan(5000);
    expect(d.counts).toEqual({ removed: 1, changed: 2, added: 1 });
    console.info(`diffed ${base.length} lines in ${elapsed.toFixed(1)} ms`);
    expect(elapsed).toBeLessThan(500);
  });

  it('diffs completely different snapshots within the line limit', () => {
    const a = Array.from({ length: 3000 }, (_, i) => `  "a${i}": ${i},`).join('\n');
    const b = Array.from({ length: 3000 }, (_, i) => `  "b${i}": ${i},`).join('\n');
    const d = diff(a, b);
    expect(d.counts).toEqual({ removed: 3000, changed: 0, added: 3000 });
  });
});

describe('toSideBySide', () => {
  it('fills both sides for same and changed lines and leaves gaps otherwise', () => {
    const d = diff(lines('{', '  "a": 1,', '  "b": 2', '}'), lines('{', '  "b": 3,', '  "c": 4', '}'));
    expect(toSideBySide(d.lines)).toEqual([
      { left: { number: 1, text: '{', kind: 'same' }, right: { number: 1, text: '{', kind: 'same' }, lineIndex: 0 },
      { left: { number: 2, text: '  "a": 1,', kind: 'removed' }, right: null, lineIndex: 1 },
      {
        left: { number: 3, text: '  "b": 2', kind: 'changed' },
        right: { number: 2, text: '  "b": 3,', kind: 'changed' },
        lineIndex: 2,
      },
      { left: null, right: { number: 3, text: '  "c": 4', kind: 'added' }, lineIndex: 3 },
      { left: { number: 4, text: '}', kind: 'same' }, right: { number: 4, text: '}', kind: 'same' }, lineIndex: 4 },
    ]);
  });

  it('returns no rows for no lines', () => {
    expect(toSideBySide([])).toEqual([]);
  });
});
