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

import { Code, ConnectError } from '@connectrpc/connect';
import type { DocumentSummary } from 'api/types';

// VerifyState is what the Quick Start "See it live" step knows about the
// Quick Start document.
export type VerifyState =
  | { status: 'checking' }
  | { status: 'waiting' }
  | { status: 'connected'; attached: number; counter?: number }
  | { status: 'error'; message: string };

export const VERIFY_POLL_INTERVAL = 3000;

// VERIFY_TRANSIENT_RETRIES is how many transient failures in a row the poller
// rides out, backing off, before it shows an error.
export const VERIFY_TRANSIENT_RETRIES = 3;

// isTransient tells whether a failure is likely to pass on its own, such as a
// network blip or a server that is briefly unavailable.
export function isTransient(error: unknown): boolean {
  if (!(error instanceof ConnectError)) return true;
  return error.code === Code.Unavailable || error.code === Code.DeadlineExceeded || error.code === Code.Unknown;
}

// isNotFound tells whether a GetDocument failure means the document does not
// exist yet. The admin server answers with the NotFound status code.
export function isNotFound(error: unknown): boolean {
  return error instanceof ConnectError && error.code === Code.NotFound;
}

// fromDocument maps a fetched document to the connected state. GetDocument
// does not return presences, so the count is the attached clients: one per
// open tab, plus any that left without detaching until the server drops them.
export function fromDocument(doc: DocumentSummary): VerifyState {
  return { status: 'connected', attached: doc.attachedClients, counter: readCounter(doc.root) };
}

// readCounter reads the Quick Start demo's shared counter from the document
// root, so the page can follow the clicks made in the user's app.
export function readCounter(root: string): number | undefined {
  try {
    const value: unknown = JSON.parse(root);
    if (value && typeof value === 'object' && 'counter' in value) {
      const counter = (value as { counter: unknown }).counter;
      if (typeof counter === 'number') return counter;
    }
  } catch {
    // A root that is not JSON has no counter to show.
  }
  return undefined;
}

// fromError maps a failed fetch: a missing document means the app has not
// connected yet; anything else is an error the user can retry.
export function fromError(error: unknown): VerifyState {
  if (isNotFound(error)) return { status: 'waiting' };
  const raw = error instanceof ConnectError ? error.rawMessage : error instanceof Error ? error.message : '';
  return { status: 'error', message: raw.replace(/^\[[a-z_]+\]\s*/, '') || 'Unknown error' };
}

export type VerifyPoller = {
  start(): void;
  stop(): void;
  setVisible(visible: boolean): void;
  retry(): void;
};

/**
 * `createVerifyPoller` fetches the document, waits `interval` after each
 * answer, and fetches again. Requests never overlap. It pauses while the page
 * is hidden. Transient failures are retried with backoff a few times; after
 * that, or on any other error, it halts until `retry`.
 */
export function createVerifyPoller({
  fetch,
  onState,
  visible = true,
  interval = VERIFY_POLL_INTERVAL,
}: {
  fetch: () => Promise<DocumentSummary>;
  onState: (state: VerifyState) => void;
  visible?: boolean;
  interval?: number;
}): VerifyPoller {
  let isVisible = visible;
  let stopped = false;
  let halted = false;
  let inFlight = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const clearTimer = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };

  const run = () => {
    clearTimer();
    if (stopped || halted || inFlight || !isVisible) return;
    inFlight = true;
    fetch()
      .then(
        (doc) => ({ state: fromDocument(doc), transient: false }),
        (error: unknown) => ({ state: fromError(error), transient: isTransient(error) }),
      )
      .then(({ state, transient }) => {
        inFlight = false;
        if (stopped) return;
        if (state.status === 'error' && transient && failures < VERIFY_TRANSIENT_RETRIES) {
          failures += 1;
          if (isVisible) timer = setTimeout(run, interval * 2 ** failures);
          return;
        }
        failures = 0;
        onState(state);
        if (state.status === 'error') {
          halted = true;
          return;
        }
        if (isVisible) timer = setTimeout(run, interval);
      });
  };

  return {
    start: run,
    stop() {
      stopped = true;
      clearTimer();
    },
    setVisible(next) {
      isVisible = next;
      if (!next) clearTimer();
      else if (timer === undefined) run();
    },
    retry() {
      if (stopped || !halted) return;
      halted = false;
      failures = 0;
      onState({ status: 'checking' });
      run();
    },
  };
}
