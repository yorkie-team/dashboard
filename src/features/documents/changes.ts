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

// formatOperationCounts renders a change's operation counts, most frequent
// first, e.g. "edit 3 · set 1". Ties are ordered by name so rows are stable.
export function formatOperationCounts(counts: Record<string, number>): string {
  return Object.entries(counts)
    .filter(([, count]) => count > 0)
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .map(([name, count]) => `${name} ${count}`)
    .join(' · ');
}

// MAX_CLIENT_KEYS is the most client keys one ListChanges request may filter
// by; the server rejects more with ErrTooManyChangeFilters.
export const MAX_CLIENT_KEYS = 100;

// parseClientKeys splits a filter input into distinct client keys. Keys are
// separated by commas and trimmed, so a key may contain spaces; a key that
// contains a comma cannot be entered.
export function parseClientKeys(input: string): Array<string> {
  return Array.from(
    new Set(
      input
        .split(',')
        .map((key) => key.trim())
        .filter((key) => key !== ''),
    ),
  );
}
