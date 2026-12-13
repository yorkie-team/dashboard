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

import { format, fromUnixTime, isSameDay, isSameYear, subDays } from 'date-fns';
import { RevisionSummary } from 'api';

// formatRevisionDate formats a revision's creation time like the rest of the
// History page, e.g. "Dec 13, 9:20 AM" or "Dec 13, 21:20".
export function formatRevisionDate(createdAt: number, use24HourClock: boolean): string {
  return format(fromUnixTime(createdAt), `MMM d, ${use24HourClock ? 'HH:mm' : 'h:mm a'}`);
}

// formatRevisionTime formats only the time of day, for rows under a day
// heading, e.g. "9:20 AM" or "21:20".
export function formatRevisionTime(createdAt: number, use24HourClock: boolean): string {
  return format(fromUnixTime(createdAt), use24HourClock ? 'HH:mm' : 'h:mm a');
}

// revisionName names a revision in prose and in option lists: "Revision 130 ·
// handoff" or "Revision 130" when the number is known, otherwise the label,
// or the date when the revision has no label.
// Autosaves can share a minute, so an unlabeled revision without a number
// also names its position in the change history: "Dec 13, 9:20 AM · seq 131".
export function revisionName(
  rev: Pick<RevisionSummary, 'label' | 'createdAt' | 'serverSeq'>,
  number: number | null,
  use24HourClock: boolean,
): string {
  if (number !== null) return rev.label ? `Revision ${number} · ${rev.label}` : `Revision ${number}`;
  if (rev.label) return rev.label;
  const date = formatRevisionDate(rev.createdAt, use24HourClock);
  return rev.serverSeq > 0 ? `${date} · seq ${rev.serverSeq}` : date;
}

// revisionOptionText renders a revision in a native select: the name, then
// the date unless the name already is the date.
export function revisionOptionText(
  rev: Pick<RevisionSummary, 'label' | 'createdAt' | 'serverSeq'>,
  number: number | null,
  use24HourClock: boolean,
): string {
  const name = revisionName(rev, number, use24HourClock);
  const date = formatRevisionDate(rev.createdAt, use24HourClock);
  return name.startsWith(date) ? name : `${name} · ${date}`;
}

// dayHeading names the day of a revision relative to now: "Today",
// "Yesterday", "Mon, Dec 8" within this year, "Dec 8, 2025" before it.
export function dayHeading(createdAt: number, now: Date): string {
  const date = fromUnixTime(createdAt);
  if (isSameDay(date, now)) return 'Today';
  if (isSameDay(date, subDays(now, 1))) return 'Yesterday';
  return isSameYear(date, now) ? format(date, 'EEE, MMM d') : format(date, 'MMM d, yyyy');
}

export type RevisionDayGroup<T> = {
  key: string; // yyyy-MM-dd, unique among the groups
  heading: string;
  rows: Array<{ revision: T; index: number }>; // index in the flat list
};

// groupByDay splits the loaded list, newest first, into runs of revisions
// created on the same day. Each row keeps its index in the flat list so that
// keyboard navigation can work on the flat order.
export function groupByDay<T extends Pick<RevisionSummary, 'createdAt'>>(
  revisions: Array<T>,
  now: Date,
): Array<RevisionDayGroup<T>> {
  const groups: Array<RevisionDayGroup<T>> = [];
  const seen = new Map<string, number>();
  let lastDay = '';
  revisions.forEach((revision, index) => {
    const day = format(fromUnixTime(revision.createdAt), 'yyyy-MM-dd');
    if (groups.length > 0 && day === lastDay) {
      groups[groups.length - 1].rows.push({ revision, index });
      return;
    }
    lastDay = day;
    // Out-of-order timestamps can bring a day back; keep keys unique.
    const count = seen.get(day) ?? 0;
    seen.set(day, count + 1);
    groups.push({
      key: count === 0 ? day : `${day}-${count}`,
      heading: dayHeading(revision.createdAt, now),
      rows: [{ revision, index }],
    });
  });
  return groups;
}

export type RevisionRowState = {
  selected: boolean;
  base: boolean; // the effective base of the comparison
  inRange: boolean; // strictly between the base and the selected revision
  baseEligible: boolean; // older than the selected revision: can be the base
};

// rowStates computes the state of every row in the loaded list, newest first.
// Base, range and eligibility apply only when showBase is set.
export function rowStates(
  revisions: Array<{ id: string }>,
  selectedId: string | null,
  baseId: string | null,
  showBase: boolean,
): Array<RevisionRowState> {
  const selectedIndex = selectedId === null ? -1 : revisions.findIndex((r) => r.id === selectedId);
  const baseIndex =
    showBase && baseId !== null && baseId !== selectedId ? revisions.findIndex((r) => r.id === baseId) : -1;
  return revisions.map((r, i) => ({
    selected: i === selectedIndex,
    base: i === baseIndex,
    inRange: selectedIndex >= 0 && baseIndex > selectedIndex && i > selectedIndex && i < baseIndex,
    baseEligible: showBase && selectedIndex >= 0 && i > selectedIndex,
  }));
}

// olderThan returns the revisions older than the selected one, newest first:
// the choices for the base of a comparison.
export function olderThan<T extends { id: string }>(revisions: Array<T>, selectedId: string | null): Array<T> {
  const index = selectedId === null ? -1 : revisions.findIndex((r) => r.id === selectedId);
  return index < 0 ? [] : revisions.slice(index + 1);
}

// keyTargetIndex maps a key on a row to the row index it moves to in the list,
// newest first, or null when the key is not a navigation key or the list is
// empty. Up is newer, Down is older.
export function keyTargetIndex(key: string, current: number, length: number): number | null {
  if (length === 0) return null;
  const from = current < 0 ? 0 : current;
  switch (key) {
    case 'ArrowUp':
      return Math.max(0, from - 1);
    case 'ArrowDown':
      return Math.min(length - 1, from + 1);
    case 'Home':
      return 0;
    case 'End':
      return length - 1;
    default:
      return null;
  }
}

export type StepDirection = 'older' | 'newer';

// stepIndex returns the index an Older/Newer button selects in the list,
// newest first, or null at the end of the loaded list. Without a selection
// both buttons start from the newest revision.
export function stepIndex(selectedIndex: number, length: number, direction: StepDirection): number | null {
  if (length === 0) return null;
  if (selectedIndex < 0) return 0;
  const next = direction === 'older' ? selectedIndex + 1 : selectedIndex - 1;
  return next >= 0 && next < length ? next : null;
}

// revealScrollTop returns the scrollTop that brings an item fully into a
// vertically scrolling viewport with some margin, or the current scrollTop
// when it is already visible. Positions are relative to the scroll content.
export function revealScrollTop(
  scrollTop: number,
  viewportHeight: number,
  itemTop: number,
  itemHeight: number,
  margin: number,
): number {
  if (itemTop - margin < scrollTop) return Math.max(0, itemTop - margin);
  if (itemTop + itemHeight + margin > scrollTop + viewportHeight) {
    // An item taller than the viewport shows its top.
    return Math.max(0, Math.min(itemTop - margin, itemTop + itemHeight + margin - viewportHeight));
  }
  return scrollTop;
}
