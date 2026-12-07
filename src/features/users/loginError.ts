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

// LOGIN_ERROR_PARAM is the query parameter with which the server sends the
// browser back after a provider login failed.
export const LOGIN_ERROR_PARAM = 'login_error';

// loginErrorMessages explains the error codes of the server. The server names
// only the kind of failure; the details are in the server log.
const loginErrorMessages: Record<string, string> = {
  busy: 'Too many sign-ins are in progress. Please try again in a moment.',
  invalid_state: 'Your sign-in session expired or was already used. Please try again.',
  rejected: 'The sign-in could not be verified. Please try again.',
  invalid_username: 'The name of your account cannot be used as a Yorkie username.',
  username_taken: 'The username of your account is already used by another Yorkie account.',
  provider_error: 'The sign-in provider did not respond as expected. Please try again later.',
  server_error: 'Something went wrong on the server. Please try again later.',
};

const unknownLoginErrorMessage = 'Please try again.';

// loginErrorMessage returns the message to show for the given error code, or
// null when there is no error. A code it does not know, as from a newer
// server, gets a general message.
export function loginErrorMessage(code: string | null): string | null {
  if (!code) return null;
  return Object.prototype.hasOwnProperty.call(loginErrorMessages, code)
    ? loginErrorMessages[code]
    : unknownLoginErrorMessage;
}
