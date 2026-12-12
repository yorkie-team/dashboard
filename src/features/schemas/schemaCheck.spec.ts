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

import { describe, it, expect, vi } from 'vitest';

// The package's main entry is a UMD build that Node loads as an ES module
// without exports; the browser build resolves the ES build, so test that one.
vi.mock(
  '@yorkie-js/schema',
  // @ts-expect-error The ES build has no declaration file of its own.
  () => import('@yorkie-js/schema/dist/yorkie-js-schema.es.js'),
);

import { checkSchema, INCOMPLETE_MESSAGE, MISSING_DOCUMENT_MESSAGE } from './schemaCheck';

describe('checkSchema', () => {
  it('returns the ruleset of a valid schema', () => {
    const { problems, ruleset } = checkSchema('type Document = { title: string; };');
    expect(problems).toEqual([]);
    expect(ruleset).toContainEqual({ path: '$.title', type: 'string' });
  });

  it('rejects an empty schema', () => {
    expect(checkSchema('').problems).toEqual([expect.objectContaining({ message: MISSING_DOCUMENT_MESSAGE })]);
    expect(checkSchema('// only a comment').ruleset).toBeNull();
  });

  it('reports an unknown type at its line', () => {
    const { problems } = checkSchema('type Document = {\n  a: Foo;\n};');
    expect(problems).toEqual([expect.objectContaining({ line: 2, message: "Type 'Foo' is not defined." })]);
  });

  it('reports incomplete input instead of throwing', () => {
    const { problems, ruleset } = checkSchema('type ');
    expect(ruleset).toBeNull();
    expect(problems).toEqual([expect.objectContaining({ line: 1, column: 5, message: INCOMPLETE_MESSAGE })]);
  });
});
