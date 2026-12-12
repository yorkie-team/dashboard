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
import { formatOperationCounts, parseClientKeys } from './changes';

describe('formatOperationCounts', () => {
  it('orders operations by count, then by name', () => {
    expect(formatOperationCounts({ set: 1, edit: 3, add: 1 })).toEqual('edit 3 · add 1 · set 1');
  });

  it('skips zero counts and renders nothing for no operations', () => {
    expect(formatOperationCounts({ remove: 0, style: 2 })).toEqual('style 2');
    expect(formatOperationCounts({})).toEqual('');
  });
});

describe('parseClientKeys', () => {
  it('splits on commas, trims, and drops empties and duplicates', () => {
    expect(parseClientKeys(' alice, bob ,,alice ')).toEqual(['alice', 'bob']);
    expect(parseClientKeys('   ')).toEqual([]);
  });

  it('keeps spaces inside a key', () => {
    expect(parseClientKeys('alice smith, agent-summarizer')).toEqual(['alice smith', 'agent-summarizer']);
  });
});
