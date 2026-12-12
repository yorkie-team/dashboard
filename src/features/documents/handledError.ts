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

import type { AsyncThunkPayloadCreator } from '@reduxjs/toolkit';
import { Code, ConnectError } from '@connectrpc/connect';
import { fromErrorCode, fromErrorDetails } from 'api/converter';
import { RPCError, RPCStatusCode } from 'api/types';

/**
 * `handledError` wraps a thunk payload creator whose failure the calling view
 * shows inline. The rejection is marked as handled so the global error modal
 * stays closed. An expired session still goes to the global handler, which
 * signs the user out.
 */
export function handledError<Returned, ThunkArg>(
  fn: (arg: ThunkArg) => Promise<Returned>,
): AsyncThunkPayloadCreator<Returned, ThunkArg> {
  return async (arg, thunkAPI) => {
    try {
      return await fn(arg);
    } catch (error: unknown) {
      if (error instanceof ConnectError && error.code === Code.Unauthenticated) throw error;
      const rejected =
        error instanceof ConnectError
          ? new RPCError(JSON.stringify(error.code), error.message, fromErrorDetails(error), fromErrorCode(error))
          : error;
      // createAppThunk's config carries the rejected meta, which this generic signature does not see.
      const rejectWithValue = thunkAPI.rejectWithValue as (value: unknown, meta: unknown) => unknown;
      return rejectWithValue({ error: rejected }, { isHandledError: true }) as never;
    }
  };
}

// getErrorCode returns the RPC status code of a rejected thunk payload, if any.
export function getErrorCode(payload: unknown): RPCStatusCode | null {
  const error = (payload as { error?: unknown } | undefined)?.error;
  if (error instanceof RPCError) return Number(error.code) as RPCStatusCode;
  return null;
}

// getErrorMessage returns the message of a rejected thunk payload without the
// `[code]` prefix that the server adds.
export function getErrorMessage(payload: unknown): string {
  const error = (payload as { error?: unknown } | undefined)?.error;
  if (!(error instanceof Error)) return 'Unknown error';
  return error.message.replace(/^\[[a-z_]+\]\s*/, '');
}

// isDocumentAttached tells whether a rejected delete failed because clients
// are still attached. It trusts the server's error code and falls back to the
// status code only when the server sends none.
export function isDocumentAttached(payload: unknown): boolean {
  const error = (payload as { error?: unknown } | undefined)?.error;
  if (error instanceof RPCError && error.errorCode) return error.errorCode === 'ErrDocumentAttached';
  return getErrorCode(payload) === RPCStatusCode.FAILED_PRECONDITION;
}
