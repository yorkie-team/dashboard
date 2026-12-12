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
  | { status: 'connected'; online: number; hasData: boolean }
  | { status: 'error'; message: string };

export const VERIFY_POLL_INTERVAL = 3000;

// isNotFound tells whether a GetDocument failure means the document does not
// exist yet. The admin server answers with the NotFound status code.
export function isNotFound(error: unknown): boolean {
  return error instanceof ConnectError && error.code === Code.NotFound;
}

// hasDocumentData tells whether the document root holds any value.
export function hasDocumentData(root: string): boolean {
  try {
    const value: unknown = JSON.parse(root);
    if (value && typeof value === 'object') return Object.keys(value).length > 0;
    return value !== null && value !== undefined;
  } catch {
    return root.trim() !== '' && root.trim() !== '{}';
  }
}

// fromDocument maps a fetched document to the connected state. The online
// count is one per attached client, which is one per open browser tab.
// GetDocument does not return presences, so the attached count is the source.
export function fromDocument(doc: DocumentSummary): VerifyState {
  return { status: 'connected', online: doc.attachedClients, hasData: hasDocumentData(doc.root) };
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
 * is hidden and halts on an error until `retry`.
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
      .then(fromDocument, fromError)
      .then((state) => {
        inFlight = false;
        if (stopped) return;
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
      onState({ status: 'checking' });
      run();
    },
  };
}
