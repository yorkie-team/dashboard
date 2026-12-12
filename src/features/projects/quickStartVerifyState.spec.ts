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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Code, ConnectError } from '@connectrpc/connect';
import type { DocumentSummary } from 'api/types';
import {
  createVerifyPoller,
  fromDocument,
  fromError,
  isTransient,
  readCounter,
  VerifyState,
} from './quickStartVerifyState';

function doc(overrides: Partial<DocumentSummary> = {}): DocumentSummary {
  return {
    id: 'id',
    key: 'my-doc',
    root: '{}',
    attachedClients: 0,
    createdAt: 0,
    accessedAt: 0,
    updatedAt: 0,
    schemaKey: '',
    ...overrides,
  };
}

describe('verify state', () => {
  it('waits while the document is not found', () => {
    expect(fromError(new ConnectError('my-doc: document not found', Code.NotFound))).toEqual({ status: 'waiting' });
  });

  it('reports any other failure as an error', () => {
    expect(fromError(new ConnectError('boom', Code.Unavailable))).toEqual({ status: 'error', message: 'boom' });
    expect(fromError(new Error('offline'))).toEqual({ status: 'error', message: 'offline' });
  });

  it('counts the attached clients and reads the demo counter', () => {
    expect(fromDocument(doc({ attachedClients: 2 }))).toEqual({ status: 'connected', attached: 2 });
    expect(fromDocument(doc({ attachedClients: 1, root: '{"counter":3}' }))).toEqual({
      status: 'connected',
      attached: 1,
      counter: 3,
    });
  });

  it('reads the counter only when it is a number', () => {
    expect(readCounter('{"counter":0}')).toBe(0);
    expect(readCounter('{"counter":"x"}')).toBeUndefined();
    expect(readCounter('{}')).toBeUndefined();
    expect(readCounter('')).toBeUndefined();
  });

  it('treats network and availability failures as transient', () => {
    expect(isTransient(new ConnectError('down', Code.Unavailable))).toBe(true);
    expect(isTransient(new Error('Failed to fetch'))).toBe(true);
    expect(isTransient(new ConnectError('denied', Code.PermissionDenied))).toBe(false);
  });
});

describe('createVerifyPoller', () => {
  const notFound = () => Promise.reject(new ConnectError('not found', Code.NotFound));

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(fetch: () => Promise<DocumentSummary>, visible = true) {
    const states: Array<VerifyState> = [];
    const fetchSpy = vi.fn(fetch);
    const poller = createVerifyPoller({ fetch: fetchSpy, onState: (s) => states.push(s), visible, interval: 3000 });
    return { poller, states, fetchSpy };
  }

  it('polls every interval after each answer, never overlapping', async () => {
    let resolve: (d: DocumentSummary) => void = () => {};
    const { poller, fetchSpy, states } = setup(() => new Promise((r) => (resolve = r)));
    poller.start();
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // A slow answer: no second request while the first is in flight.
    await vi.advanceTimersByTimeAsync(10000);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    resolve(doc({ attachedClients: 1 }));
    await vi.advanceTimersByTimeAsync(0);
    expect(states).toEqual([{ status: 'connected', attached: 1 }]);
    await vi.advanceTimersByTimeAsync(2999);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    poller.stop();
  });

  it('pauses while hidden and resumes at once when visible', async () => {
    const { poller, fetchSpy } = setup(notFound);
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    poller.setVisible(false);
    await vi.advanceTimersByTimeAsync(30000);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    poller.setVisible(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    poller.stop();
  });

  it('does not start while the page is hidden', async () => {
    const { poller, fetchSpy } = setup(notFound, false);
    poller.start();
    await vi.advanceTimersByTimeAsync(10000);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('halts on an error until retry', async () => {
    let fail = true;
    const { poller, fetchSpy, states } = setup(() =>
      fail ? Promise.reject(new ConnectError('broken', Code.Internal)) : notFound(),
    );
    poller.start();
    await vi.advanceTimersByTimeAsync(30000);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(states).toEqual([{ status: 'error', message: 'broken' }]);

    // Becoming visible again does not restart a halted poller.
    poller.setVisible(false);
    poller.setVisible(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    fail = false;
    poller.retry();
    await vi.advanceTimersByTimeAsync(0);
    expect(states.slice(1)).toEqual([{ status: 'checking' }, { status: 'waiting' }]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    poller.stop();
  });

  it('rides out transient failures with backoff before showing an error', async () => {
    let failures = 2;
    const { poller, fetchSpy, states } = setup(() =>
      failures-- > 0 ? Promise.reject(new ConnectError('down', Code.Unavailable)) : notFound(),
    );
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(states).toEqual([]);
    await vi.advanceTimersByTimeAsync(6000);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(12000);
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(states).toEqual([{ status: 'waiting' }]);
    poller.stop();
  });

  it('shows the error once transient failures keep coming', async () => {
    const { poller, fetchSpy, states } = setup(() => Promise.reject(new ConnectError('down', Code.Unavailable)));
    poller.start();
    await vi.advanceTimersByTimeAsync(6000 + 12000 + 24000);
    expect(fetchSpy).toHaveBeenCalledTimes(4);
    expect(states).toEqual([{ status: 'error', message: 'down' }]);
    await vi.advanceTimersByTimeAsync(60000);
    expect(fetchSpy).toHaveBeenCalledTimes(4);
    poller.stop();
  });

  it('ignores an answer that arrives after stop', async () => {
    let resolve: (d: DocumentSummary) => void = () => {};
    const { poller, states, fetchSpy } = setup(() => new Promise((r) => (resolve = r)));
    poller.start();
    poller.stop();
    resolve(doc());
    await vi.advanceTimersByTimeAsync(10000);
    expect(states).toEqual([]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
