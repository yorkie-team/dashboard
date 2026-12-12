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
import { formatNumber, MISSING_VALUE } from './format';

describe('formatNumber', () => {
  it('keeps a real zero', () => {
    expect(formatNumber(0)).toBe('0');
  });

  it('shows an unknown number as missing, not zero', () => {
    expect(formatNumber(undefined)).toBe(MISSING_VALUE);
    expect(formatNumber(null)).toBe(MISSING_VALUE);
  });
});
