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

// Contract shared by the diff engine (this file), RevisionDiffView and
// DocumentHistory. The engine compares two formatted YSON snapshots line by
// line.

// removed: only in the old snapshot. added: only in the new one. changed: a
// removed line paired with the added line that replaced it (same indentation
// and the same object key, or both bare values at the same indentation).
export type DiffLineKind = 'same' | 'removed' | 'changed' | 'added';

export type DiffLine = {
  kind: DiffLineKind;
  // 1-based line numbers; null where the line does not exist on that side.
  oldNumber: number | null;
  newNumber: number | null;
  // The new text, or the old text for a removed line.
  text: string;
  // The old text of a changed line.
  oldText?: string;
};

// A run of consecutive non-same lines of one kind.
export type DiffHunk = {
  kind: Exclude<DiffLineKind, 'same'>;
  // Index range into RevisionDiff.lines: start inclusive, end exclusive.
  start: number;
  end: number;
  // Short label for a jump chip, from the new line numbers ("2-3", "18"), or
  // the old ones for a removed run ("old 2").
  label: string;
};

export type RevisionDiff = {
  lines: Array<DiffLine>;
  hunks: Array<DiffHunk>;
  counts: { removed: number; changed: number; added: number };
};

export type DiffResult = { tooLarge: false; diff: RevisionDiff } | { tooLarge: true; lineCount: number };

// One row of the side-by-side view; null is a gap on that side.
export type SideBySideCell = { number: number; text: string; kind: DiffLineKind };
export type SideBySideRow = { left: SideBySideCell | null; right: SideBySideCell | null; lineIndex: number };

// Above this many lines in either snapshot the engine does not diff.
export const MAX_DIFF_LINES = 20000;

export function diffSnapshots(oldText: string, newText: string): DiffResult {
  const a = splitLines(oldText);
  const b = splitLines(newText);
  if (a.length > MAX_DIFF_LINES || b.length > MAX_DIFF_LINES) {
    return { tooLarge: true, lineCount: Math.max(a.length, b.length) };
  }

  // Lines are compared without a trailing comma, so `"a": 1` and `"a": 1,`
  // align and surface as a changed line rather than a remove + add.
  const ids = new Map<string, number>();
  const intern = (line: string): number => {
    const key = line.endsWith(',') ? line.slice(0, -1) : line;
    let id = ids.get(key);
    if (id === undefined) {
      id = ids.size;
      ids.set(key, id);
    }
    return id;
  };
  const ka = Int32Array.from(a, intern);
  const kb = Int32Array.from(b, intern);

  const matches = lcsMatches(ka, kb, ids.size);
  pullMatchesEarlier(ka, kb, matches);
  const changedA = unmatchedFlags(a.length, matches.a);
  const changedB = unmatchedFlags(b.length, matches.b);
  slideGroups(a, ka, changedA);
  slideGroups(b, kb, changedB);

  const lines = buildLines(a, b, changedA, changedB);
  const counts = { removed: 0, changed: 0, added: 0 };
  for (const line of lines) {
    if (line.kind !== 'same') counts[line.kind]++;
  }
  return { tooLarge: false, diff: { lines, hunks: buildHunks(lines), counts } };
}

export function toSideBySide(lines: Array<DiffLine>): Array<SideBySideRow> {
  return lines.map((line, lineIndex) => {
    const { kind } = line;
    const left =
      line.oldNumber === null || kind === 'added'
        ? null
        : { number: line.oldNumber, text: kind === 'changed' ? (line.oldText ?? '') : line.text, kind };
    const right =
      line.newNumber === null || kind === 'removed' ? null : { number: line.newNumber, text: line.text, kind };
    return { left, right, lineIndex };
  });
}

function splitLines(text: string): Array<string> {
  return text === '' ? [] : text.split('\n');
}

type Matches = { a: Array<number>; b: Array<number> };

// lcsMatches runs Myers only on lines that occur on both sides. A line that
// never occurs on the other side cannot be part of any common subsequence, so
// the result is still minimal, and two mostly different snapshots no longer
// cost O(N * D).
function lcsMatches(a: Int32Array, b: Int32Array, idCount: number): Matches {
  const inA = new Uint8Array(idCount);
  const inB = new Uint8Array(idCount);
  for (const id of a) inA[id] = 1;
  for (const id of b) inB[id] = 1;
  const keepA: Array<number> = [];
  const keepB: Array<number> = [];
  for (let i = 0; i < a.length; i++) if (inB[a[i]]) keepA.push(i);
  for (let j = 0; j < b.length; j++) if (inA[b[j]]) keepB.push(j);

  const matches = myersMatches(
    Int32Array.from(keepA, (i) => a[i]),
    Int32Array.from(keepB, (j) => b[j]),
  );
  return { a: matches.a.map((i) => keepA[i]), b: matches.b.map((j) => keepB[j]) };
}

// myersMatches returns the matched index pairs of a minimal edit script, in
// order. It is the linear-space variant of Myers' O(ND) algorithm: trim the
// common prefix and suffix, find the middle snake, and recurse on both halves.
function myersMatches(a: Int32Array, b: Int32Array): Matches {
  const out: Matches = { a: [], b: [] };
  const push = (i: number, j: number) => {
    out.a.push(i);
    out.b.push(j);
  };

  const recurse = (aLo: number, aHi: number, bLo: number, bHi: number): void => {
    while (aLo < aHi && bLo < bHi && a[aLo] === b[bLo]) push(aLo++, bLo++);
    let suffix = 0;
    while (aHi - suffix > aLo && bHi - suffix > bLo && a[aHi - 1 - suffix] === b[bHi - 1 - suffix]) suffix++;
    aHi -= suffix;
    bHi -= suffix;

    if (aLo < aHi && bLo < bHi) {
      const [x, y, u, v] = middleSnake(a, aLo, aHi - aLo, b, bLo, bHi - bLo);
      recurse(aLo, aLo + x, bLo, bLo + y);
      for (let s = 0; s < u - x; s++) push(aLo + x + s, bLo + y + s);
      recurse(aLo + u, aHi, bLo + v, bHi);
    }
    for (let s = 0; s < suffix; s++) push(aHi + s, bHi + s);
  };

  recurse(0, a.length, 0, b.length);
  return out;
}

// middleSnake finds the middle snake of a[aLo, aLo+n) against b[bLo, bLo+m),
// both non-empty, as [x, y, u, v] relative to the window: the snake runs from
// (x, y) to (u, v).
function middleSnake(
  a: Int32Array,
  aLo: number,
  n: number,
  b: Int32Array,
  bLo: number,
  m: number,
): [number, number, number, number] {
  const max = Math.ceil((n + m) / 2);
  const offset = max + 1;
  const forward = new Int32Array(2 * max + 3);
  const backward = new Int32Array(2 * max + 3);
  const delta = n - m;
  const odd = (delta & 1) !== 0;

  for (let d = 0; d <= max; d++) {
    for (let k = -d; k <= d; k += 2) {
      let x =
        k === -d || (k !== d && forward[offset + k - 1] < forward[offset + k + 1])
          ? forward[offset + k + 1]
          : forward[offset + k - 1] + 1;
      let y = x - k;
      const x0 = x;
      const y0 = y;
      while (x < n && y < m && a[aLo + x] === b[bLo + y]) {
        x++;
        y++;
      }
      forward[offset + k] = x;
      const c = delta - k;
      if (odd && c >= -(d - 1) && c <= d - 1 && x + backward[offset + c] >= n) return [x0, y0, x, y];
    }

    for (let c = -d; c <= d; c += 2) {
      let x =
        c === -d || (c !== d && backward[offset + c - 1] < backward[offset + c + 1])
          ? backward[offset + c + 1]
          : backward[offset + c - 1] + 1;
      let y = x - c;
      const x0 = x;
      const y0 = y;
      while (x < n && y < m && a[aLo + n - 1 - x] === b[bLo + m - 1 - y]) {
        x++;
        y++;
      }
      backward[offset + c] = x;
      const k = delta - c;
      if (!odd && k >= -d && k <= d && x + forward[offset + k] >= n) return [n - x, m - y, n - x0, m - y0];
    }
  }
  throw new Error('middleSnake: no overlap');
}

// pullMatchesEarlier moves each match to the earliest equal line in the gap
// before it. The edit stays minimal, and a closing line that gained a comma
// stays next to the entry it closes: appending `{...}` after `}` shows `}` ->
// `},` as changed followed by the new entry, not the new entry spliced in
// before the old `}`.
function pullMatchesEarlier(a: Int32Array, b: Int32Array, matches: Matches): void {
  let prevI = -1;
  let prevJ = -1;
  for (let p = 0; p < matches.a.length; p++) {
    const key = a[matches.a[p]];
    for (let i = prevI + 1; i < matches.a[p]; i++) {
      if (a[i] === key) {
        matches.a[p] = i;
        break;
      }
    }
    for (let j = prevJ + 1; j < matches.b[p]; j++) {
      if (b[j] === key) {
        matches.b[p] = j;
        break;
      }
    }
    prevI = matches.a[p];
    prevJ = matches.b[p];
  }
}

function unmatchedFlags(length: number, matched: Array<number>): Uint8Array {
  const flags = new Uint8Array(length).fill(1);
  for (const i of matched) flags[i] = 0;
  return flags;
}

// slideGroups shifts each run of unmatched lines along equal neighbours (the
// alignment stays valid since matched lines pair up in order) so that the run
// is bracket-balanced where possible: removing the middle entry of an array
// shows `{`, `"x": ...`, `},` rather than `"x": ...`, `},`, `{`.
function slideGroups(lines: Array<string>, keys: Int32Array, changed: Uint8Array): void {
  const n = changed.length;
  const depth = new Map<number, number>();
  const delta = (i: number): number => {
    let d = depth.get(i);
    if (d === undefined) {
      d = bracketDelta(lines[i]);
      depth.set(i, d);
    }
    return d;
  };
  const balanced = (start: number, len: number): boolean => {
    let level = 0;
    for (let i = start; i < start + len; i++) {
      level += delta(i);
      if (level < 0) return false;
    }
    return level === 0;
  };

  let s = 0;
  while (s < n) {
    if (!changed[s]) {
      s++;
      continue;
    }
    let e = s;
    while (e < n && changed[e]) e++;
    const len = e - s;

    // The run may slide while the line it uncovers equals the one it covers,
    // stopping before it would touch another run.
    let lo = s;
    while (lo > 0 && !changed[lo - 1] && keys[lo - 1] === keys[lo - 1 + len] && (lo < 2 || !changed[lo - 2])) lo--;
    let hi = s;
    while (
      hi + len < n &&
      !changed[hi + len] &&
      keys[hi] === keys[hi + len] &&
      (hi + len + 1 >= n || !changed[hi + len + 1])
    )
      hi++;

    let best = s;
    if (lo !== hi && !balanced(s, len)) {
      for (let dist = 1; s - dist >= lo || s + dist <= hi; dist++) {
        if (s + dist <= hi && balanced(s + dist, len)) {
          best = s + dist;
          break;
        }
        if (s - dist >= lo && balanced(s - dist, len)) {
          best = s - dist;
          break;
        }
      }
    }
    if (best !== s) {
      changed.fill(0, s, e);
      changed.fill(1, best, best + len);
    }
    s = Math.max(e, best + len);
  }
}

// bracketDelta is the net count of opening minus closing brackets on a line,
// ignoring those inside string literals.
function bracketDelta(line: string): number {
  let delta = 0;
  let inString = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '{' || ch === '[' || ch === '(') delta++;
    else if (ch === '}' || ch === ']' || ch === ')') delta--;
  }
  return delta;
}

function buildLines(a: Array<string>, b: Array<string>, changedA: Uint8Array, changedB: Uint8Array): Array<DiffLine> {
  const lines: Array<DiffLine> = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    const removedStart = i;
    while (i < a.length && changedA[i]) i++;
    const addedStart = j;
    while (j < b.length && changedB[j]) j++;
    pairBlock(a, removedStart, i, b, addedStart, j, lines);

    if (i < a.length && j < b.length) {
      if (a[i] === b[j]) {
        lines.push({ kind: 'same', oldNumber: i + 1, newNumber: j + 1, text: b[j] });
      } else {
        lines.push({ kind: 'changed', oldNumber: i + 1, newNumber: j + 1, text: b[j], oldText: a[i] });
      }
      i++;
      j++;
    }
  }
  return lines;
}

const KEYED_LINE = /^(\s*)"((?:[^"\\]|\\.)*)":/;
const INDENT = /^\s*/;

// A line that only opens or closes a container, such as `}`, `],` or `Text(`.
const BRACKET_LINE = /^\s*([[\]{}()]|[A-Za-z]+\()\s*,?\s*$/;

// pairToken identifies what a line may pair with: the same key at the same
// indentation, the same bracket at the same indentation, or any other bare
// value at the same indentation. A `}` never pairs with a `]`.
function pairToken(line: string): string {
  const keyed = KEYED_LINE.exec(line);
  if (keyed) return `${keyed[1].length}:"${keyed[2]}"`;
  const indent = INDENT.exec(line)![0].length;
  const bracket = BRACKET_LINE.exec(line);
  if (bracket) return `${indent}:${bracket[1]}`;
  return `${indent}:`;
}

// Above this many cells the pairing falls back from an LCS table to a greedy
// in-order scan.
const MAX_PAIR_CELLS = 1_000_000;

// pairBlock emits a replaced block (old a[aLo, aHi) replaced by new
// b[bLo, bHi)). Lines are paired into changed lines by an order-keeping LCS on
// their pair tokens; the rest stay removed or added, removed first.
function pairBlock(
  a: Array<string>,
  aLo: number,
  aHi: number,
  b: Array<string>,
  bLo: number,
  bHi: number,
  out: Array<DiffLine>,
): void {
  const k = aHi - aLo;
  const m = bHi - bLo;
  const pairs: Array<[number, number]> = [];
  if (k > 0 && m > 0) {
    const ta = a.slice(aLo, aHi).map(pairToken);
    const tb = b.slice(bLo, bHi).map(pairToken);
    if ((k + 1) * (m + 1) <= MAX_PAIR_CELLS) {
      const w = m + 1;
      const table = new Int32Array((k + 1) * w);
      for (let x = k - 1; x >= 0; x--) {
        for (let y = m - 1; y >= 0; y--) {
          table[x * w + y] =
            ta[x] === tb[y] ? table[(x + 1) * w + y + 1] + 1 : Math.max(table[(x + 1) * w + y], table[x * w + y + 1]);
        }
      }
      let x = 0;
      let y = 0;
      while (x < k && y < m) {
        if (ta[x] === tb[y]) pairs.push([x++, y++]);
        else if (table[(x + 1) * w + y] >= table[x * w + y + 1]) x++;
        else y++;
      }
    } else {
      // Greedy: pair each old line with the next new line of the same token.
      const positions = new Map<string, { at: Array<number>; next: number }>();
      tb.forEach((token, y) => {
        const entry = positions.get(token);
        if (entry) entry.at.push(y);
        else positions.set(token, { at: [y], next: 0 });
      });
      let y = 0;
      for (let x = 0; x < k && y < m; x++) {
        const entry = positions.get(ta[x]);
        if (!entry) continue;
        while (entry.next < entry.at.length && entry.at[entry.next] < y) entry.next++;
        if (entry.next < entry.at.length) {
          pairs.push([x, entry.at[entry.next]]);
          y = entry.at[entry.next] + 1;
        }
      }
    }
  }

  let x = 0;
  let y = 0;
  const flush = (xEnd: number, yEnd: number) => {
    for (; x < xEnd; x++) out.push({ kind: 'removed', oldNumber: aLo + x + 1, newNumber: null, text: a[aLo + x] });
    for (; y < yEnd; y++) out.push({ kind: 'added', oldNumber: null, newNumber: bLo + y + 1, text: b[bLo + y] });
  };
  for (const [px, py] of pairs) {
    flush(px, py);
    out.push({
      kind: 'changed',
      oldNumber: aLo + px + 1,
      newNumber: bLo + py + 1,
      text: b[bLo + py],
      oldText: a[aLo + px],
    });
    x++;
    y++;
  }
  flush(k, m);
}

function rangeLabel(first: number, last: number): string {
  return first === last ? `${first}` : `${first}–${last}`;
}

function buildHunks(lines: Array<DiffLine>): Array<DiffHunk> {
  const hunks: Array<DiffHunk> = [];
  let start = 0;
  while (start < lines.length) {
    const { kind } = lines[start];
    let end = start + 1;
    while (end < lines.length && lines[end].kind === kind) end++;
    if (kind !== 'same') {
      const label =
        kind === 'removed'
          ? `old ${rangeLabel(lines[start].oldNumber!, lines[end - 1].oldNumber!)}`
          : rangeLabel(lines[start].newNumber!, lines[end - 1].newNumber!);
      hunks.push({ kind, start, end, label });
    }
    start = end;
  }
  return hunks;
}
