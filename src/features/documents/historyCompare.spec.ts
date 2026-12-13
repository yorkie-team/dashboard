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
import { describeChangeRange, pickBaseId } from './historyCompare';

const revisions = [{ id: 'r8' }, { id: 'r7' }, { id: 'r6' }, { id: 'r5' }];

describe('pickBaseId', () => {
  it('uses the previous revision by default', () => {
    expect(pickBaseId(revisions, 'r8', null)).toBe('r7');
    expect(pickBaseId(revisions, 'r6', null)).toBe('r5');
  });

  it('returns null for the oldest loaded revision or an unknown one', () => {
    expect(pickBaseId(revisions, 'r5', null)).toBeNull();
    expect(pickBaseId(revisions, 'missing', null)).toBeNull();
    expect(pickBaseId(revisions, null, null)).toBeNull();
  });

  it('uses a range start older than the selection', () => {
    expect(pickBaseId(revisions, 'r8', 'r5')).toBe('r5');
  });

  it('ignores a range start that is not older than the selection', () => {
    expect(pickBaseId(revisions, 'r6', 'r7')).toBe('r5');
    expect(pickBaseId(revisions, 'r6', 'r6')).toBe('r5');
    expect(pickBaseId(revisions, 'r6', 'gone')).toBe('r5');
  });
});

describe('describeChangeRange', () => {
  it('counts the changes after the base up to the target', () => {
    expect(describeChangeRange({ id: 'a', serverSeq: 28, epoch: 0 }, { id: 'b', serverSeq: 36, epoch: 0 })).toEqual({
      text: '8 changes between these revisions · seq 29 → 36',
      canList: true,
    });
  });

  it('names a single change by its seq', () => {
    expect(describeChangeRange({ id: 'a', serverSeq: 35, epoch: 2 }, { id: 'b', serverSeq: 36, epoch: 2 }).text).toBe(
      '1 change between these revisions · seq 36',
    );
  });

  it('cannot list across a compaction or without anchors', () => {
    expect(describeChangeRange({ id: 'a', serverSeq: 5, epoch: 0 }, { id: 'b', serverSeq: 3, epoch: 1 }).canList).toBe(
      false,
    );
    expect(describeChangeRange({ id: 'a', serverSeq: 0, epoch: 0 }, { id: 'b', serverSeq: 9, epoch: 0 }).canList).toBe(
      false,
    );
  });

  it('reports no changes between revisions at the same seq', () => {
    expect(describeChangeRange({ id: 'a', serverSeq: 9, epoch: 0 }, { id: 'b', serverSeq: 9, epoch: 0 })).toEqual({
      text: 'No changes between these revisions.',
      canList: false,
    });
  });
});
