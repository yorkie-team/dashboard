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
import { loginNoticeMessage, readAuthState, safeRedirectPath } from './authRedirect';

describe('safeRedirectPath', () => {
  it('follows paths of the app with their query and hash', () => {
    expect(safeRedirectPath('/projects/demo-app/settings')).toBe('/projects/demo-app/settings');
    expect(safeRedirectPath('/invite?token=abc#x')).toBe('/invite?token=abc#x');
  });

  it('rejects other sites and values that are not paths', () => {
    expect(safeRedirectPath('https://example.com/projects')).toBeNull();
    expect(safeRedirectPath('//example.com/projects')).toBeNull();
    expect(safeRedirectPath('/\\example.com')).toBeNull();
    expect(safeRedirectPath('projects')).toBeNull();
    expect(safeRedirectPath(undefined)).toBeNull();
    expect(safeRedirectPath(42)).toBeNull();
  });

  it('skips the auth pages themselves', () => {
    expect(safeRedirectPath('/')).toBeNull();
    expect(safeRedirectPath('/login?notice=signed-out')).toBeNull();
    expect(safeRedirectPath('/signup')).toBeNull();
  });
});

describe('loginNoticeMessage', () => {
  it('explains each notice and ignores unknown codes', () => {
    expect(loginNoticeMessage('session-expired')).toBe('Your session expired. Sign in again.');
    expect(loginNoticeMessage('account-created')).toBe('Account created. Sign in to continue.');
    expect(loginNoticeMessage('unknown')).toBeNull();
    expect(loginNoticeMessage('toString')).toBeNull();
    expect(loginNoticeMessage(null)).toBeNull();
  });
});

describe('readAuthState', () => {
  it('keeps only fields of the expected types', () => {
    expect(readAuthState({ from: '/projects', notice: 'account-created', username: 'alice' })).toEqual({
      from: '/projects',
      notice: 'account-created',
      username: 'alice',
    });
    expect(readAuthState({ from: 1, notice: 'bogus' })).toEqual({
      from: undefined,
      notice: undefined,
      username: undefined,
    });
    expect(readAuthState(null)).toEqual({});
  });
});
