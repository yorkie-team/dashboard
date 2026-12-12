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

import { useEffect, useRef, useState } from 'react';
import { DiffResult, diffSnapshots } from './revisionDiff';

// Below this many lines in total, diffing takes a few milliseconds, so it runs
// inline and the view never flashes a loading state.
const INLINE_MAX_LINES = 4000;

function countLines(text: string): number {
  let count = 1;
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) count++;
  return count;
}

function createWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  try {
    return new Worker(new URL('./revisionDiff.worker.ts', import.meta.url), { type: 'module' });
  } catch (e) {
    return null;
  }
}

// useSnapshotDiff diffs two snapshots, in a Web Worker when they are large.
// It returns null until the result for the current pair is ready, and never a
// result for an earlier pair.
export function useSnapshotDiff(oldText: string | null, newText: string | null): DiffResult | null {
  const [state, setState] = useState<{ oldText: string; newText: string; result: DiffResult } | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const requestRef = useRef(0);
  // True while the worker is still diffing an earlier pair.
  const busyRef = useRef(false);

  useEffect(() => {
    if (oldText === null || newText === null) return;
    if (state && state.oldText === oldText && state.newText === newText) return;
    const id = ++requestRef.current;
    if (countLines(oldText) + countLines(newText) <= INLINE_MAX_LINES) {
      setState({ oldText, newText, result: diffSnapshots(oldText, newText) });
      return;
    }
    // A diff cannot be interrupted, so a worker still busy with a stale pair is
    // replaced instead of queueing the new pair behind it.
    if (busyRef.current && workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    if (!workerRef.current) workerRef.current = createWorker();
    const worker = workerRef.current;
    if (!worker) {
      setState({ oldText, newText, result: diffSnapshots(oldText, newText) });
      return;
    }
    const onMessage = (event: MessageEvent<{ id: number; result: DiffResult }>) => {
      if (event.data.id !== id || requestRef.current !== id) return;
      busyRef.current = false;
      setState({ oldText, newText, result: event.data.result });
    };
    worker.addEventListener('message', onMessage);
    busyRef.current = true;
    worker.postMessage({ id, oldText, newText });
    return () => worker.removeEventListener('message', onMessage);
    // state is read only to skip a pair that is already diffed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [oldText, newText]);

  useEffect(() => () => workerRef.current?.terminate(), []);

  if (oldText === null || newText === null || !state) return null;
  return state.oldText === oldText && state.newText === newText ? state.result : null;
}
