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

import { describe, expect, it } from 'vitest';
import { RPCStatusCode } from 'api/types';
import reducer, { setGlobalError, resetGlobalError } from './globalErrorSlice';

const initial = reducer(undefined, resetGlobalError());

describe('globalErrorSlice', () => {
  it('titles the failed action and keeps the raw message as a detail', () => {
    const state = reducer(
      initial,
      setGlobalError({
        statusCode: RPCStatusCode.NOT_FOUND,
        errorMessage: '[not_found] todo-list: document not found',
        actionType: 'documents/getDocument',
      }),
    );
    expect(state.title).toBe("Couldn't load the document");
    expect(state.message).toBe('It may have been deleted or renamed. Reload the page to see the current state.');
    expect(state.detail).toBe('[not_found] todo-list: document not found');
  });

  it('falls back to a title per status code', () => {
    const state = reducer(initial, setGlobalError({ statusCode: RPCStatusCode.NOT_FOUND, errorMessage: 'x' }));
    expect(state.title).toBe('Not found');
  });

  it('explains an attached document by its server error code', () => {
    const state = reducer(
      initial,
      setGlobalError({
        statusCode: RPCStatusCode.FAILED_PRECONDITION,
        errorMessage: '[failed_precondition] remove document Document (6b1d): document is attached',
        errorCode: 'ErrDocumentAttached',
        actionType: 'documents/removeDocumentByAdmin',
      }),
    );
    expect(state.title).toBe("Couldn't delete the document");
    expect(state.message).toMatch(/still has this document attached/);
    expect(state.detail).toMatch(/\(ErrDocumentAttached\)$/);
  });

  it('explains a schema version that is still in use', () => {
    const state = reducer(
      initial,
      setGlobalError({
        statusCode: RPCStatusCode.INTERNAL,
        errorMessage: '[internal] schema todo@3 is being used',
        actionType: 'schemas/removeSchema',
      }),
    );
    expect(state.title).toBe("Couldn't delete the schema version");
    expect(state.message).toMatch(/uses this schema version/);
  });

  it('tells a non-member they have no access', () => {
    const state = reducer(
      initial,
      setGlobalError({
        statusCode: RPCStatusCode.NOT_FOUND,
        errorMessage: '[not_found] find project member: project member not found',
        errorCode: 'ErrMemberNotFound',
      }),
    );
    expect(state.title).toBe('No access to this project');
  });

  it('does not blame the user when the member to change is already gone', () => {
    const state = reducer(
      initial,
      setGlobalError({
        statusCode: RPCStatusCode.NOT_FOUND,
        errorMessage: '[not_found] find project member: project member not found',
        errorCode: 'ErrMemberNotFound',
        actionType: 'members/removeMember',
      }),
    );
    expect(state.title).toBe("Couldn't remove the member");
    expect(state.message).toBe('It may have been deleted or renamed. Reload the page to see the current state.');
  });

  it('titles a failed invite link', () => {
    const state = reducer(
      initial,
      setGlobalError({
        statusCode: RPCStatusCode.PERMISSION_DENIED,
        errorMessage: 'x',
        actionType: 'members/createInvite',
      }),
    );
    expect(state.title).toBe("Couldn't create the invite link");
  });

  it('offers a reload only when the server is unreachable or slow', () => {
    const unavailable = reducer(initial, setGlobalError({ statusCode: RPCStatusCode.UNAVAILABLE, errorMessage: 'x' }));
    expect(unavailable.action).toBe('reload');
    const invalid = reducer(initial, setGlobalError({ statusCode: RPCStatusCode.INVALID_ARGUMENT, errorMessage: 'x' }));
    expect(invalid.action).toBeNull();
  });

  it('does not show raw text for unknown errors', () => {
    const state = reducer(initial, setGlobalError({ statusCode: null, errorMessage: '[internal] boom' }));
    expect(state.title).toBe('Something went wrong');
    expect(state.message).not.toContain('boom');
    expect(state.detail).toBe('[internal] boom');
  });
});
