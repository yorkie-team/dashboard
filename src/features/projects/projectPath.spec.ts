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
import { projectPath } from './projectPath';

describe('projectPath', () => {
  it('keeps the section when switching projects', () => {
    expect(projectPath('/projects/a/apikeys', 'a', 'b')).toBe('/projects/b/apikeys');
    expect(projectPath('/dashboard/projects/a/settings', 'a', 'b')).toBe('/projects/b/settings');
  });

  it('falls back to the section list for a detail route', () => {
    expect(projectPath('/projects/a/documents/todo/history', 'a', 'b')).toBe('/projects/b/documents');
    expect(projectPath('/projects/a/schemas/todo', 'a', 'b')).toBe('/projects/b/schemas');
  });

  it('opens the overview from the overview or an unknown route', () => {
    expect(projectPath('/projects/a', 'a', 'b')).toBe('/projects/b');
    expect(projectPath('/projects/a/unknown', 'a', 'b')).toBe('/projects/b');
  });
});
