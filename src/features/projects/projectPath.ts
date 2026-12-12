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

// Project sections that exist for every project. Detail routes such as a document or a
// schema belong to one project, so switching falls back to the section's list.
const PROJECT_SECTIONS = ['quickstart', 'documents', 'schemas', 'channels', 'apikeys', 'settings'];

/**
 * `projectPath` returns the same section of another project, e.g. API keys on A → API keys on B.
 */
export function projectPath(pathname: string, currentName: string, nextName: string): string {
  const prefix = `/projects/${currentName}/`;
  const index = pathname.indexOf(prefix);
  const section = index === -1 ? '' : pathname.slice(index + prefix.length).split('/')[0];
  const base = `/projects/${encodeURIComponent(nextName)}`;
  return PROJECT_SECTIONS.includes(section) ? `${base}/${section}` : base;
}
