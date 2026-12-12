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

import { format, fromUnixTime } from 'date-fns';
import { RevisionSummary } from 'api';

// toChronological turns the loaded list, newest first, into the timeline
// order: oldest on the left, newest on the right.
export function toChronological(revisions: Array<RevisionSummary>): Array<RevisionSummary> {
  return [...revisions].reverse();
}

export type ResolvedRange = { fromIndex: number; toIndex: number };

// resolveRange finds two revisions in the chronological list and orders them
// older first. It returns null when either is missing or both are the same.
export function resolveRange(
  ordered: Array<{ id: string }>,
  aId: string | null,
  bId: string | null,
): ResolvedRange | null {
  if (aId === null || bId === null || aId === bId) return null;
  const a = ordered.findIndex((r) => r.id === aId);
  const b = ordered.findIndex((r) => r.id === bId);
  if (a < 0 || b < 0) return null;
  return { fromIndex: Math.min(a, b), toIndex: Math.max(a, b) };
}

export type BlockState = {
  selected: boolean;
  compared: boolean;
  inRange: boolean;
  pending: boolean;
};

// blockStates computes the visual state of every block. In range mode the
// band covers the blocks strictly between compareId and selectedId.
export function blockStates(
  ordered: Array<{ id: string }>,
  selectedId: string | null,
  compareId: string | null,
  rangeMode: boolean,
  pendingId: string | null,
): Array<BlockState> {
  const range = rangeMode ? resolveRange(ordered, compareId, selectedId) : null;
  return ordered.map((r, i) => ({
    selected: r.id === selectedId,
    compared: r.id === compareId && compareId !== selectedId,
    inRange: range !== null && i > range.fromIndex && i < range.toIndex,
    pending: rangeMode && r.id === pendingId,
  }));
}

export type RangeClickResult = { pendingId: string | null; range: { fromId: string; toId: string } | null };

// rangeClick applies a click in range mode. The first click sets a pending
// start, a click on the pending block cancels it, and a click on another
// block completes the range ordered older first.
export function rangeClick(
  ordered: Array<{ id: string }>,
  pendingId: string | null,
  clickedId: string,
): RangeClickResult {
  if (pendingId === null || !ordered.some((r) => r.id === pendingId)) {
    return { pendingId: clickedId, range: null };
  }
  if (pendingId === clickedId) return { pendingId: null, range: null };
  const range = resolveRange(ordered, pendingId, clickedId)!;
  return { pendingId: null, range: { fromId: ordered[range.fromIndex].id, toId: ordered[range.toIndex].id } };
}

// keyTargetIndex maps a roving-tabindex key to the block index it moves to,
// or null when the key is not a navigation key or the list is empty.
export function keyTargetIndex(key: string, current: number, length: number): number | null {
  if (length === 0) return null;
  const from = current < 0 ? length - 1 : current;
  switch (key) {
    case 'ArrowLeft':
      return Math.max(0, from - 1);
    case 'ArrowRight':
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

// stepIndex returns the block a Newer/Older button selects in normal mode,
// or null at the end of the loaded list. Without a selection both buttons
// start from the newest revision.
export function stepIndex(selectedIndex: number, length: number, direction: StepDirection): number | null {
  if (length === 0) return null;
  if (selectedIndex < 0) return length - 1;
  const next = direction === 'older' ? selectedIndex - 1 : selectedIndex + 1;
  return next >= 0 && next < length ? next : null;
}

// stepRange shifts a range by one block, keeping its width, or returns null
// when either end would leave the loaded list.
export function stepRange(range: ResolvedRange, length: number, direction: StepDirection): ResolvedRange | null {
  const delta = direction === 'older' ? -1 : 1;
  const fromIndex = range.fromIndex + delta;
  const toIndex = range.toIndex + delta;
  if (fromIndex < 0 || toIndex >= length) return null;
  return { fromIndex, toIndex };
}

// formatRevisionDate formats a revision's creation time like the rest of the
// History page.
export function formatRevisionDate(createdAt: number, use24HourClock: boolean): string {
  return format(fromUnixTime(createdAt), `MMM d, ${use24HourClock ? 'HH:mm' : 'h:mm a'}`);
}

// revisionTitle renders "Revision N · label", or whichever part is known.
export function revisionTitle(label: string, number: number | null): string {
  const parts = [];
  if (number !== null) parts.push(`Revision ${number}`);
  if (label) parts.push(label);
  return parts.length > 0 ? parts.join(' · ') : 'Unlabeled revision';
}

// revisionAriaLabel renders a block's accessible name, e.g.
// "Revision 7, title, Dec 12, 11:02 PM, compared with".
export function revisionAriaLabel(
  label: string,
  number: number | null,
  date: string,
  state: BlockState,
  rangeMode: boolean,
): string {
  const parts = [number !== null ? `Revision ${number}` : 'Revision'];
  if (label) parts.push(label);
  parts.push(date);
  if (rangeMode) {
    if (state.selected) parts.push('range end');
    else if (state.compared) parts.push('range start');
    else if (state.inRange) parts.push('in range');
    if (state.pending) parts.push('pending start');
  } else {
    if (state.selected) parts.push('shown');
    if (state.compared) parts.push('compared with');
  }
  return parts.join(', ');
}

// endLabel renders the text over one end of the strip, e.g.
// "Oldest loaded · snapshot-4 · Dec 12, 9:02 PM".
export function endLabel(end: 'oldest' | 'latest', hasMore: boolean, label: string, date: string): string {
  const name = end === 'latest' ? 'Latest' : hasMore ? 'Oldest loaded' : 'Oldest';
  return [name, label, date].filter((part) => part !== '').join(' · ');
}

// revealScrollLeft returns the scrollLeft that brings an item fully into a
// horizontally scrolling viewport with some margin, or the current scrollLeft
// when it is already visible. Positions are relative to the scroll content.
export function revealScrollLeft(
  scrollLeft: number,
  viewportWidth: number,
  itemLeft: number,
  itemWidth: number,
  margin: number,
): number {
  if (itemLeft - margin < scrollLeft) return Math.max(0, itemLeft - margin);
  if (itemLeft + itemWidth + margin > scrollLeft + viewportWidth) {
    return Math.max(0, itemLeft + itemWidth + margin - viewportWidth);
  }
  return scrollLeft;
}

// clampTooltipLeft centers a tooltip of the given width on anchorCenter and
// keeps it inside the viewport. It returns the tooltip's left edge.
export function clampTooltipLeft(anchorCenter: number, width: number, viewportWidth: number, margin: number): number {
  const left = anchorCenter - width / 2;
  const max = viewportWidth - margin - width;
  if (max < margin) return margin;
  return Math.min(Math.max(left, margin), max);
}

// tooltipTop places a tooltip below its anchor when it fits in the viewport,
// otherwise above it. When neither fits it stays below, at the margin. It
// returns the tooltip's top edge.
export function tooltipTop(
  anchorTop: number,
  anchorBottom: number,
  height: number,
  viewportHeight: number,
  gap: number,
  margin: number,
): number {
  const below = anchorBottom + gap;
  if (below + height <= viewportHeight - margin) return below;
  const above = anchorTop - gap - height;
  if (above >= margin) return above;
  return below;
}
