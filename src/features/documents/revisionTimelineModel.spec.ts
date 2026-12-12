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
  blockStates,
  clampTooltipLeft,
  endLabel,
  keyTargetIndex,
  rangeClick,
  resolveRange,
  revealScrollLeft,
  revisionAriaLabel,
  revisionTitle,
  stepIndex,
  stepRange,
  toChronological,
  tooltipTop,
} from './revisionTimelineModel';

const rev = (id: string): RevisionSummary => ({
  id,
  label: id,
  description: '',
  snapshot: '',
  createdAt: 0,
  serverSeq: 0,
  epoch: 0,
});

// ordered is the chronological list a..e, oldest first.
const ordered = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }));

describe('toChronological', () => {
  it('reverses the newest-first list without mutating it', () => {
    const loaded = [rev('c'), rev('b'), rev('a')];
    expect(toChronological(loaded).map((r) => r.id)).toEqual(['a', 'b', 'c']);
    expect(loaded.map((r) => r.id)).toEqual(['c', 'b', 'a']);
  });
});

describe('resolveRange', () => {
  it('orders the two ends older first', () => {
    expect(resolveRange(ordered, 'd', 'b')).toEqual({ fromIndex: 1, toIndex: 3 });
    expect(resolveRange(ordered, 'b', 'd')).toEqual({ fromIndex: 1, toIndex: 3 });
  });

  it('returns null for missing, unknown, or equal ends', () => {
    expect(resolveRange(ordered, null, 'b')).toBeNull();
    expect(resolveRange(ordered, 'x', 'b')).toBeNull();
    expect(resolveRange(ordered, 'b', 'b')).toBeNull();
  });
});

describe('blockStates', () => {
  it('bands only the blocks strictly between the ends in range mode', () => {
    const states = blockStates(ordered, 'e', 'b', true, null);
    expect(states.map((s) => s.inRange)).toEqual([false, false, true, true, false]);
    expect(states[4].selected).toBe(true);
    expect(states[1].compared).toBe(true);
  });

  it('draws no band outside range mode and marks pending only in range mode', () => {
    expect(blockStates(ordered, 'e', 'b', false, 'c').some((s) => s.inRange || s.pending)).toBe(false);
    expect(blockStates(ordered, 'e', 'b', true, 'c')[2].pending).toBe(true);
  });

  it('does not mark the shown revision as compared with itself', () => {
    expect(blockStates(ordered, 'c', 'c', false, null)[2]).toEqual({
      selected: true,
      compared: false,
      inRange: false,
      pending: false,
    });
  });
});

describe('rangeClick', () => {
  it('sets a pending start on the first click', () => {
    expect(rangeClick(ordered, null, 'd')).toEqual({ pendingId: 'd', range: null });
  });

  it('cancels when the pending block is clicked again', () => {
    expect(rangeClick(ordered, 'd', 'd')).toEqual({ pendingId: null, range: null });
  });

  it('completes the range older first on the second click', () => {
    expect(rangeClick(ordered, 'd', 'a')).toEqual({ pendingId: null, range: { fromId: 'a', toId: 'd' } });
    expect(rangeClick(ordered, 'a', 'd')).toEqual({ pendingId: null, range: { fromId: 'a', toId: 'd' } });
  });

  it('starts over when the pending block is no longer loaded', () => {
    expect(rangeClick(ordered, 'gone', 'b')).toEqual({ pendingId: 'b', range: null });
  });
});

describe('keyTargetIndex', () => {
  it('moves left and right within bounds', () => {
    expect(keyTargetIndex('ArrowLeft', 2, 5)).toBe(1);
    expect(keyTargetIndex('ArrowLeft', 0, 5)).toBe(0);
    expect(keyTargetIndex('ArrowRight', 2, 5)).toBe(3);
    expect(keyTargetIndex('ArrowRight', 4, 5)).toBe(4);
  });

  it('jumps to the ends and ignores other keys', () => {
    expect(keyTargetIndex('Home', 3, 5)).toBe(0);
    expect(keyTargetIndex('End', 1, 5)).toBe(4);
    expect(keyTargetIndex('Enter', 1, 5)).toBeNull();
    expect(keyTargetIndex('ArrowLeft', 0, 0)).toBeNull();
  });

  it('starts from the newest block without a current index', () => {
    expect(keyTargetIndex('ArrowLeft', -1, 5)).toBe(3);
  });
});

describe('stepIndex and stepRange', () => {
  it('steps one block and stops at the ends', () => {
    expect(stepIndex(2, 5, 'older')).toBe(1);
    expect(stepIndex(2, 5, 'newer')).toBe(3);
    expect(stepIndex(0, 5, 'older')).toBeNull();
    expect(stepIndex(4, 5, 'newer')).toBeNull();
    expect(stepIndex(-1, 5, 'older')).toBe(4);
  });

  it('shifts a range keeping its width', () => {
    expect(stepRange({ fromIndex: 1, toIndex: 3 }, 5, 'older')).toEqual({ fromIndex: 0, toIndex: 2 });
    expect(stepRange({ fromIndex: 0, toIndex: 2 }, 5, 'older')).toBeNull();
    expect(stepRange({ fromIndex: 2, toIndex: 4 }, 5, 'newer')).toBeNull();
  });
});

describe('labels', () => {
  it('renders the title from whatever is known', () => {
    expect(revisionTitle('v1', 7)).toBe('Revision 7 · v1');
    expect(revisionTitle('v1', null)).toBe('v1');
    expect(revisionTitle('', 7)).toBe('Revision 7');
    expect(revisionTitle('', null)).toBe('Unlabeled revision');
  });

  it('names a block with its state', () => {
    const state = { selected: false, compared: true, inRange: false, pending: false };
    expect(revisionAriaLabel('v1', 7, 'Dec 12, 11:02 PM', state, false)).toBe(
      'Revision 7, v1, Dec 12, 11:02 PM, compared with',
    );
    expect(revisionAriaLabel('', null, 'Dec 12, 11:02 PM', state, true)).toBe(
      'Revision, Dec 12, 11:02 PM, range start',
    );
  });

  it('names the ends', () => {
    expect(endLabel('oldest', true, 'v1', 'Dec 12, 9:02 PM')).toBe('Oldest loaded · v1 · Dec 12, 9:02 PM');
    expect(endLabel('oldest', false, '', 'Dec 12, 9:02 PM')).toBe('Oldest · Dec 12, 9:02 PM');
    expect(endLabel('latest', true, 'v9', 'Dec 12, 11:35 PM')).toBe('Latest · v9 · Dec 12, 11:35 PM');
  });
});

describe('geometry', () => {
  it('scrolls only as far as needed to reveal an item', () => {
    expect(revealScrollLeft(100, 200, 150, 8, 16)).toBe(100);
    expect(revealScrollLeft(100, 200, 90, 8, 16)).toBe(74);
    expect(revealScrollLeft(100, 200, 300, 8, 16)).toBe(124);
    expect(revealScrollLeft(0, 200, 4, 8, 16)).toBe(0);
  });

  it('places a tooltip below its anchor, above when below does not fit', () => {
    expect(tooltipTop(100, 128, 60, 800, 8, 8)).toBe(136);
    expect(tooltipTop(700, 728, 60, 800, 8, 8)).toBe(632);
    expect(tooltipTop(20, 48, 900, 800, 8, 8)).toBe(56);
  });

  it('keeps a tooltip inside the viewport', () => {
    expect(clampTooltipLeft(500, 200, 1000, 8)).toBe(400);
    expect(clampTooltipLeft(20, 200, 1000, 8)).toBe(8);
    expect(clampTooltipLeft(990, 200, 1000, 8)).toBe(792);
    expect(clampTooltipLeft(50, 400, 300, 8)).toBe(8);
  });
});
