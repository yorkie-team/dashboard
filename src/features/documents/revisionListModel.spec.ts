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
import { RevisionSummary } from 'api';
import {
  dayHeading,
  formatRevisionDate,
  formatRevisionTime,
  groupByDay,
  keyTargetIndex,
  olderThan,
  revealScrollTop,
  revisionName,
  revisionOptionText,
  rowStates,
  stepIndex,
} from './revisionListModel';

// unix converts a local wall-clock time to unix seconds, so the specs do not
// depend on the machine's time zone.
const unix = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime() / 1000;

const rev = (id: string, createdAt = 0, label = ''): RevisionSummary => ({
  id,
  label,
  description: '',
  snapshot: '',
  createdAt,
  serverSeq: 0,
  epoch: 0,
});

// Newest first, as loaded.
const list = ['e', 'd', 'c', 'b', 'a'].map((id) => rev(id));

describe('formatRevisionDate', () => {
  it('formats in 12- and 24-hour clocks', () => {
    const t = unix(2026, 12, 13, 21, 20);
    expect(formatRevisionDate(t, false)).toBe('Dec 13, 9:20 PM');
    expect(formatRevisionDate(t, true)).toBe('Dec 13, 21:20');
    expect(formatRevisionTime(t, false)).toBe('9:20 PM');
    expect(formatRevisionTime(t, true)).toBe('21:20');
  });
});

describe('revisionName', () => {
  const t = unix(2026, 12, 13, 9, 20);
  it('leads with the number when known', () => {
    expect(revisionName({ label: 'handoff', createdAt: t, serverSeq: 0 }, 130, false)).toBe('Revision 130 · handoff');
    expect(revisionName({ label: '', createdAt: t, serverSeq: 0 }, 130, false)).toBe('Revision 130');
  });
  it('falls back to the label, then the date', () => {
    expect(revisionName({ label: 'handoff', createdAt: t, serverSeq: 0 }, null, false)).toBe('handoff');
    expect(revisionName({ label: '', createdAt: t, serverSeq: 0 }, null, false)).toBe('Dec 13, 9:20 AM');
    expect(revisionName({ label: '', createdAt: t, serverSeq: 131 }, null, false)).toBe('Dec 13, 9:20 AM · seq 131');
  });
});

describe('revisionOptionText', () => {
  const t = unix(2026, 12, 13, 9, 20);
  it('adds the date unless the name is the date', () => {
    expect(revisionOptionText({ label: 'handoff', createdAt: t, serverSeq: 0 }, 130, false)).toBe(
      'Revision 130 · handoff · Dec 13, 9:20 AM',
    );
    expect(revisionOptionText({ label: '', createdAt: t, serverSeq: 0 }, null, true)).toBe('Dec 13, 09:20');
  });
});

describe('dayHeading', () => {
  const now = new Date(2026, 11, 13, 10, 0);
  it('names today and yesterday', () => {
    expect(dayHeading(unix(2026, 12, 13, 0, 1), now)).toBe('Today');
    expect(dayHeading(unix(2026, 12, 12, 23, 59), now)).toBe('Yesterday');
  });
  it('adds the weekday this year and the year before it', () => {
    expect(dayHeading(unix(2026, 12, 8, 12), now)).toBe('Tue, Dec 8');
    expect(dayHeading(unix(2025, 12, 8, 12), now)).toBe('Dec 8, 2025');
  });
});

describe('groupByDay', () => {
  const now = new Date(2026, 11, 13, 10, 0);
  it('groups consecutive revisions of the same day and keeps flat indices', () => {
    const revisions = [
      rev('d', unix(2026, 12, 13, 9)),
      rev('c', unix(2026, 12, 13, 8)),
      rev('b', unix(2026, 12, 12, 22)),
      rev('a', unix(2025, 12, 8, 7)),
    ];
    const groups = groupByDay(revisions, now);
    expect(groups.map((g) => g.heading)).toEqual(['Today', 'Yesterday', 'Dec 8, 2025']);
    expect(groups[0].rows.map((r) => [r.revision.id, r.index])).toEqual([
      ['d', 0],
      ['c', 1],
    ]);
    expect(groups[2].rows[0].index).toBe(3);
  });
  it('keeps keys unique when a day comes back out of order', () => {
    const revisions = [
      rev('c', unix(2026, 12, 13, 9)),
      rev('b', unix(2026, 12, 12, 9)),
      rev('a', unix(2026, 12, 13, 8)),
    ];
    const keys = groupByDay(revisions, now).map((g) => g.key);
    expect(new Set(keys).size).toBe(3);
  });
  it('returns no groups for an empty list', () => {
    expect(groupByDay([], now)).toEqual([]);
  });
});

describe('rowStates', () => {
  it('marks only the selection when not comparing', () => {
    const states = rowStates(list, 'c', 'a', false);
    expect(states.map((s) => s.selected)).toEqual([false, false, true, false, false]);
    expect(states.some((s) => s.base || s.inRange || s.baseEligible)).toBe(false);
  });
  it('marks the base, the rows between and the older rows', () => {
    const states = rowStates(list, 'd', 'a', true);
    expect(states.map((s) => s.base)).toEqual([false, false, false, false, true]);
    expect(states.map((s) => s.inRange)).toEqual([false, false, true, true, false]);
    expect(states.map((s) => s.baseEligible)).toEqual([false, false, true, true, true]);
  });
  it('ignores a base equal to or newer than the selection', () => {
    expect(rowStates(list, 'c', 'c', true).some((s) => s.base)).toBe(false);
    const newer = rowStates(list, 'c', 'e', true);
    expect(newer[0].base).toBe(true);
    expect(newer.some((s) => s.inRange)).toBe(false);
  });
  it('allows no base without a selection', () => {
    expect(rowStates(list, null, 'a', true).some((s) => s.baseEligible || s.inRange)).toBe(false);
  });
});

describe('olderThan', () => {
  it('returns the revisions after the selection', () => {
    expect(olderThan(list, 'c').map((r) => r.id)).toEqual(['b', 'a']);
    expect(olderThan(list, 'a')).toEqual([]);
    expect(olderThan(list, null)).toEqual([]);
    expect(olderThan(list, 'missing')).toEqual([]);
  });
});

describe('keyTargetIndex', () => {
  it('moves up to newer and down to older, clamped', () => {
    expect(keyTargetIndex('ArrowUp', 2, 5)).toBe(1);
    expect(keyTargetIndex('ArrowDown', 2, 5)).toBe(3);
    expect(keyTargetIndex('ArrowUp', 0, 5)).toBe(0);
    expect(keyTargetIndex('ArrowDown', 4, 5)).toBe(4);
  });
  it('jumps with Home and End', () => {
    expect(keyTargetIndex('Home', 3, 5)).toBe(0);
    expect(keyTargetIndex('End', 1, 5)).toBe(4);
  });
  it('ignores other keys and empty lists', () => {
    expect(keyTargetIndex('ArrowLeft', 2, 5)).toBeNull();
    expect(keyTargetIndex('ArrowDown', 0, 0)).toBeNull();
  });
});

describe('stepIndex', () => {
  it('steps older down the list and newer up it', () => {
    expect(stepIndex(2, 5, 'older')).toBe(3);
    expect(stepIndex(2, 5, 'newer')).toBe(1);
  });
  it('stops at the ends of the loaded list', () => {
    expect(stepIndex(4, 5, 'older')).toBeNull();
    expect(stepIndex(0, 5, 'newer')).toBeNull();
  });
  it('starts from the newest without a selection', () => {
    expect(stepIndex(-1, 5, 'older')).toBe(0);
    expect(stepIndex(-1, 5, 'newer')).toBe(0);
    expect(stepIndex(-1, 0, 'older')).toBeNull();
  });
});

describe('revealScrollTop', () => {
  it('keeps a visible item where it is', () => {
    expect(revealScrollTop(100, 300, 150, 50, 8)).toBe(100);
  });
  it('scrolls up to an item above the viewport', () => {
    expect(revealScrollTop(100, 300, 40, 50, 8)).toBe(32);
    expect(revealScrollTop(100, 300, 4, 50, 8)).toBe(0);
  });
  it('scrolls down to an item below the viewport', () => {
    expect(revealScrollTop(100, 300, 380, 50, 8)).toBe(138);
  });
  it('shows the top of an item taller than the viewport', () => {
    expect(revealScrollTop(0, 100, 300, 200, 8)).toBe(292);
  });
});
