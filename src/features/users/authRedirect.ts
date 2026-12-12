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

// LOGIN_NOTICE_PARAM is the query parameter that tells the login page why the
// user was signed out. Sign-outs reload the page to drop the data of the
// previous session, so the reason cannot travel in the router state.
export const LOGIN_NOTICE_PARAM = 'notice';

export type LogoutReason = 'signed-out' | 'password-changed' | 'account-deleted';
export type LoginNotice = LogoutReason | 'session-expired' | 'account-created';

const loginNoticeMessages: Record<LoginNotice, string> = {
  'signed-out': 'You signed out.',
  'password-changed': 'Your password was changed. Sign in with your new password.',
  'account-deleted': 'Your account was deleted.',
  'session-expired': 'Your session expired. Sign in again.',
  'account-created': 'Account created. Sign in to continue.',
};

// loginNoticeMessage returns the message for the given notice, or null when
// there is none or the code is unknown.
export function loginNoticeMessage(code: string | null | undefined): string | null {
  if (!code) return null;
  return Object.prototype.hasOwnProperty.call(loginNoticeMessages, code)
    ? loginNoticeMessages[code as LoginNotice]
    : null;
}

// AuthLocationState is the router state passed between the protected pages,
// the login page and the signup page.
export type AuthLocationState = {
  from?: string;
  notice?: LoginNotice;
  username?: string;
};

// readAuthState reads the router state of the auth pages, which can be
// anything as other code and the browser history set it too.
export function readAuthState(state: unknown): AuthLocationState {
  if (!state || typeof state !== 'object') return {};
  const { from, notice, username } = state as Record<string, unknown>;
  return {
    from: typeof from === 'string' ? from : undefined,
    notice: typeof notice === 'string' && loginNoticeMessage(notice) ? (notice as LoginNotice) : undefined,
    username: typeof username === 'string' ? username : undefined,
  };
}

// safeRedirectPath returns the path to go back to after signing in, or null
// when the given value is not a path of this app. Only relative paths are
// followed, so that a crafted link cannot send the user to another site, and
// the auth pages themselves are skipped.
export function safeRedirectPath(from: unknown): string | null {
  if (typeof from !== 'string') return null;
  if (!from.startsWith('/') || from.startsWith('//') || from.startsWith('/\\')) return null;
  const pathname = from.split(/[?#]/)[0];
  if (pathname === '/' || pathname === '/login' || pathname === '/signup') return null;
  return from;
}
