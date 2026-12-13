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

import { RevisionSummary } from 'api';

export type HistoryView = 'snapshot' | 'diff' | 'split';

type Anchor = Pick<RevisionSummary, 'id' | 'serverSeq' | 'epoch'>;

// pickBaseId returns the revision a comparison starts from. revisions are
// listed newest first. A range start counts only while it is older than the
// selected revision; otherwise the comparison uses the previous revision.
export function pickBaseId(
  revisions: Array<Pick<RevisionSummary, 'id'>>,
  selectedId: string | null,
  rangeFromId: string | null,
): string | null {
  const selectedIndex = revisions.findIndex((rev) => rev.id === selectedId);
  if (selectedIndex < 0) return null;
  if (rangeFromId) {
    const fromIndex = revisions.findIndex((rev) => rev.id === rangeFromId);
    if (fromIndex > selectedIndex) return rangeFromId;
  }
  return revisions[selectedIndex + 1]?.id ?? null;
}

// describeChangeRange says how many changes lie between two revisions, using
// the change-history anchors (serverSeq, epoch) the server records on each
// revision. canList is true when the Changes view can list them.
export function describeChangeRange(base: Anchor, target: Anchor): { text: string; canList: boolean } {
  if (base.serverSeq <= 0 || target.serverSeq <= 0) {
    return {
      text: 'The server did not record where these revisions sit in the change history.',
      canList: false,
    };
  }
  if (base.epoch !== target.epoch) {
    return {
      text: 'The document was compacted between these revisions, so their changes cannot be listed.',
      canList: false,
    };
  }
  const count = target.serverSeq - base.serverSeq;
  if (count <= 0) return { text: 'No changes between these revisions.', canList: false };
  const range = count === 1 ? `seq ${target.serverSeq}` : `seq ${base.serverSeq + 1} → ${target.serverSeq}`;
  return { text: `${count} ${count === 1 ? 'change' : 'changes'} between these revisions · ${range}`, canList: true };
}
