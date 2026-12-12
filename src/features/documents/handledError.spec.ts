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
import { RPCError, RPCStatusCode } from 'api/types';
import { isDocumentAttached } from './handledError';

const rejected = (errorCode?: string) => ({
  error: new RPCError(String(RPCStatusCode.FAILED_PRECONDITION), 'rejected', [], errorCode),
});

describe('isDocumentAttached', () => {
  it('trusts the server error code', () => {
    expect(isDocumentAttached(rejected('ErrDocumentAttached'))).toEqual(true);
    expect(isDocumentAttached(rejected('ErrSomethingElse'))).toEqual(false);
  });

  it('falls back to the status code when the server sends no error code', () => {
    expect(isDocumentAttached(rejected())).toEqual(true);
    expect(isDocumentAttached({ error: new RPCError(String(RPCStatusCode.NOT_FOUND), 'missing') })).toEqual(false);
  });
});
