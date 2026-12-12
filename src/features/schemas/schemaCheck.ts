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

import { validate, buildRuleset, Rule } from '@yorkie-js/schema';

/**
 * `SchemaProblem` is one problem in a schema body. `line` is 1-based and
 * `column` is 0-based, the same as the diagnostics of `@yorkie-js/schema`.
 */
export type SchemaProblem = {
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  message: string;
};

export const MISSING_DOCUMENT_MESSAGE = 'Add a Document type, e.g. type Document = { title: string; }.';

const lastPosition = (body: string) => {
  const lines = body.split('\n');
  return { line: lines.length, column: lines[lines.length - 1].length };
};

// The parser throws on some incomplete input (e.g. `type `) instead of
// reporting it, and the thrown error carries no position. Point at the end,
// where the input stops.
export const INCOMPLETE_MESSAGE = 'The schema is incomplete here.';
const incompleteAtEnd = (body: string): SchemaProblem => {
  const end = lastPosition(body);
  return { line: end.line, column: end.column, endLine: end.line, endColumn: end.column, message: INCOMPLETE_MESSAGE };
};

/**
 * `checkSchema` returns the problems of the given schema body, and the
 * ruleset when there are none. Unlike `validate`, it never throws, and it
 * reports a body without a `Document` type, the root every schema needs.
 */
export function checkSchema(body: string): { problems: Array<SchemaProblem>; ruleset: Array<Rule> | null } {
  try {
    const problems = validate(body)
      .errors.filter((error) => error.severity === 'error')
      .map((error) => ({
        line: error.range.start.line,
        column: error.range.start.column,
        endLine: error.range.end.line,
        endColumn: error.range.end.column,
        message: error.message,
      }));
    if (problems.length > 0) return { problems, ruleset: null };

    const ruleset = buildRuleset(body);
    if (!ruleset.some((rule) => rule.path === '$')) {
      return {
        problems: [{ line: 1, column: 0, endLine: 1, endColumn: 0, message: MISSING_DOCUMENT_MESSAGE }],
        ruleset: null,
      };
    }
    return { problems: [], ruleset };
  } catch {
    return { problems: [incompleteAtEnd(body)], ruleset: null };
  }
}
