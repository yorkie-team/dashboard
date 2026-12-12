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

import { describe, it, expect, vi, beforeEach } from 'vitest';

const { listChanges } = vi.hoisted(() => ({ listChanges: vi.fn() }));
vi.mock('@connectrpc/connect', async (importOriginal) => {
  const original = await importOriginal<typeof import('@connectrpc/connect')>();
  return { ...original, createClient: () => ({ listChanges }) };
});

import { listChangeDigests } from './index';
import { ChangeView, ListChangesRequest, ListChangesResponse } from './yorkie/v1/admin_pb';

// sentRequest encodes the request listChangeDigests sent, as it goes on the wire.
function sentRequest(): ListChangesRequest {
  const req = new ListChangesRequest(listChanges.mock.lastCall![0]);
  return ListChangesRequest.fromBinary(req.toBinary());
}

describe('listChangeDigests', () => {
  beforeEach(() => {
    listChanges.mockReset();
    listChanges.mockResolvedValue(new ListChangesResponse({ nextSeq: BigInt(7) }));
  });

  it('builds a digest request with Int64 seqs', async () => {
    const page = await listChangeDigests('doc', {
      previousSeq: 9,
      pageSize: 50,
      isForward: false,
      clientKeys: ['alice'],
      expectedEpoch: 3,
    });

    expect(listChanges).toHaveBeenCalledWith({
      documentKey: 'doc',
      previousSeq: BigInt(9),
      pageSize: 50,
      isForward: false,
      clientKeys: ['alice'],
      expectedEpoch: BigInt(3),
      view: ChangeView.DIGEST,
    });
    expect(sentRequest().view).toEqual(ChangeView.DIGEST);
    expect(page).toEqual({ digests: [], history: undefined, nextSeq: 7 });
  });

  it('sends an expected epoch of 0 and omits an unset one', async () => {
    await listChangeDigests('doc', { previousSeq: 0, pageSize: 50, isForward: true, expectedEpoch: 0 });
    expect(sentRequest().expectedEpoch).toEqual(BigInt(0));

    await listChangeDigests('doc', { previousSeq: 0, pageSize: 50, isForward: true });
    expect(sentRequest().expectedEpoch).toBeUndefined();
    expect(sentRequest().clientKeys).toEqual([]);
  });
});
