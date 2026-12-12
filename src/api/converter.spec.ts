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
import { UpdatableProjectFields } from './types';
import { fromChangeDigest, fromErrorCode, toUpdatableProjectFields } from './converter';
import { Code, ConnectError } from '@connectrpc/connect';
import { ErrorInfo } from '@buf/googleapis_googleapis.bufbuild_es/google/rpc/error_details_pb';
import { Timestamp } from '@bufbuild/protobuf';
import {
  ChangeDigest as PbChangeDigest,
  UpdatableProjectFields as PbUpdatableProjectFields,
} from './yorkie/v1/resources_pb';

// Text inputs hand their values to the API as strings even where the type says number.
const fromInput = (fields: Record<string, string>) => fields as unknown as UpdatableProjectFields;

describe('toUpdatableProjectFields', () => {
  it('encodes numeric fields given as strings from text inputs', () => {
    const pbFields = toUpdatableProjectFields(
      fromInput({
        maxSubscribersPerDocument: '10',
        maxAttachmentsPerDocument: '20',
        maxSizePerDocument: '2000000',
        snapshotThreshold: '300',
        snapshotInterval: '400',
      }),
    );

    expect(pbFields.toJson()).toEqual({
      maxSubscribersPerDocument: 10,
      maxAttachmentsPerDocument: 20,
      maxSizePerDocument: 2000000,
      snapshotThreshold: '300',
      snapshotInterval: '400',
    });
  });

  it('keeps 0 for max-per-document fields since it means unlimited', () => {
    const pbFields = toUpdatableProjectFields(fromInput({ maxSubscribersPerDocument: '0' }));

    expect(pbFields.toJson()).toEqual({ maxSubscribersPerDocument: 0 });
  });

  it('sends only the given field', () => {
    const pbFields = toUpdatableProjectFields({ name: 'new-name' });

    expect(pbFields.toJson()).toEqual({ name: 'new-name' });
  });

  it('trims allowed origins and drops empty entries', () => {
    const pbFields = toUpdatableProjectFields({ allowedOrigins: ' http://a.com , http://b.com,' });

    expect(pbFields.allowedOrigins?.origins).toEqual(['http://a.com', 'http://b.com']);
  });

  it('sends an empty origin list when allowed origins are cleared', () => {
    const pbFields = toUpdatableProjectFields({ allowedOrigins: '' });

    expect(pbFields.allowedOrigins?.origins).toEqual([]);
  });

  it('leaves allowed origins unset when not given', () => {
    const pbFields = toUpdatableProjectFields({ name: 'new-name' });

    expect(pbFields.allowedOrigins).toBeUndefined();
  });

  it('sends the channel batch window', () => {
    const pbFields = toUpdatableProjectFields({ channelBatchWindow: '10ms' });

    expect(pbFields.toJson()).toEqual({ channelBatchWindow: '10ms' });
  });

  it('sends an empty channel batch window to clear it back to the server default', () => {
    const pbFields = toUpdatableProjectFields({ channelBatchWindow: '' });

    // The Connect transport sends JSON by default; check binary too so either format keeps it.
    expect(pbFields.toJson()).toEqual({ channelBatchWindow: '' });
    expect(PbUpdatableProjectFields.fromBinary(pbFields.toBinary()).channelBatchWindow).toBe('');
  });

  it('leaves the channel batch window unset when not given', () => {
    const pbFields = toUpdatableProjectFields({ name: 'new-name' });
    const decoded = PbUpdatableProjectFields.fromBinary(pbFields.toBinary());

    expect(decoded.channelBatchWindow).toBeUndefined();
  });
});

describe('fromErrorCode', () => {
  it('reads the server error code from the ErrorInfo metadata', () => {
    const error = new ConnectError('rejected', Code.FailedPrecondition, undefined, [
      new ErrorInfo({ metadata: { code: 'ErrOwnedProjectExists' } }),
    ]);

    expect(fromErrorCode(error)).toBe('ErrOwnedProjectExists');
  });

  it('returns undefined when the error has no code', () => {
    expect(fromErrorCode(new ConnectError('rejected', Code.FailedPrecondition))).toBeUndefined();
  });
});

describe('fromChangeDigest', () => {
  it('converts the actor ID to hex and created_at to seconds', () => {
    const digest = fromChangeDigest(
      new PbChangeDigest({
        serverSeq: BigInt(42),
        clientSeq: 3,
        lamport: BigInt(7),
        actorId: new Uint8Array([0x0a, 0xff, 0x00, 0x01]),
        clientKey: 'alice',
        message: 'edit',
        createdAt: new Timestamp({ seconds: BigInt(1700000000), nanos: 0 }),
        operationCounts: { edit: 2 },
      }),
    );

    expect(digest).toEqual({
      serverSeq: 42,
      clientSeq: 3,
      lamport: 7,
      actorId: '0aff0001',
      clientKey: 'alice',
      system: false,
      compactedBase: false,
      message: 'edit',
      createdAt: 1700000000,
      operationCounts: { edit: 2 },
    });
  });

  it('leaves createdAt 0 when the timestamp is missing', () => {
    expect(fromChangeDigest(new PbChangeDigest({ serverSeq: BigInt(1) })).createdAt).toEqual(0);
  });
});
