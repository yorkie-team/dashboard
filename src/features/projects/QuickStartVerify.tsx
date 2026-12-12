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
import { getDocument } from 'api';
import { Button, Icon } from 'components';
import { createVerifyPoller, VerifyPoller, VerifyState } from './quickStartVerifyState';

// statusLine is the short line announced to screen readers on each change.
function statusLine(state: VerifyState, docKey: string): string {
  switch (state.status) {
    case 'checking':
      return '';
    case 'waiting':
      return 'Waiting for your app to connect…';
    case 'connected':
      return state.attached > 0 ? 'Connected' : 'No app has it open right now';
    case 'error':
      return `Could not check for ${docKey}`;
  }
}

function connectedSentence(attached: number, counter: number | undefined, docKey: string): string {
  if (attached === 0) {
    return `${docKey} exists, but no app has it open. Open your app again to see it here.`;
  }
  const clients = attached === 1 ? '1 client has' : `${attached} clients have`;
  const count = counter === undefined ? '' : ` The counter is at ${counter}.`;
  return `${clients} ${docKey} open.${count}`;
}

// STILL_WAITING_AFTER is how long the step waits before it suggests what to
// check, in case the app cannot reach Yorkie.
const STILL_WAITING_AFTER = 45_000;

// QuickStartVerify is the last Quick Start step. It watches the project for
// the Quick Start document and tells the user when their app has connected.
// QuickStart renders it only once the API client points at `projectName`.
export function QuickStartVerify({ projectName, docKey }: { projectName: string; docKey: string }) {
  const [state, setState] = useState<VerifyState>({ status: 'checking' });
  const pollerRef = useRef<VerifyPoller | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [stillWaiting, setStillWaiting] = useState(false);
  const waiting = state.status === 'waiting';

  useEffect(() => {
    setStillWaiting(false);
    if (!waiting) return;
    const timer = setTimeout(() => setStillWaiting(true), STILL_WAITING_AFTER);
    return () => clearTimeout(timer);
  }, [waiting]);

  useEffect(() => {
    setState({ status: 'checking' });

    const poller = createVerifyPoller({
      fetch: () => getDocument(docKey),
      onState: setState,
      visible: document.visibilityState !== 'hidden',
    });
    const onVisibilityChange = () => poller.setVisible(document.visibilityState !== 'hidden');
    pollerRef.current = poller;
    document.addEventListener('visibilitychange', onVisibilityChange);
    poller.start();

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      poller.stop();
      pollerRef.current = null;
    };
  }, [projectName, docKey]);

  // A document nobody has open reads as idle, not connected.
  const panelStatus = state.status === 'connected' && state.attached === 0 ? 'idle' : state.status;
  const documentPath = `/projects/${encodeURIComponent(projectName)}/documents/${encodeURIComponent(docKey)}`;

  return (
    <div className="qs_verify">
      <h4 className="qs_step_title">See it live</h4>
      <p className="qs_step_desc">
        Run the app, then open it in two browser tabs. Click the button in one and watch the other.
      </p>
      <div className="qs_verify_panel" data-status={panelStatus} ref={panelRef} tabIndex={-1}>
        <p className="qs_verify_status">
          <span className="qs_verify_dot" aria-hidden="true" />
          <span role="status" aria-live="polite">
            {statusLine(state, docKey)}
          </span>
        </p>
        {state.status === 'waiting' && (
          <p className="qs_verify_detail">This updates by itself as soon as your app opens {docKey}.</p>
        )}
        {state.status === 'waiting' && stillWaiting && (
          <div className="qs_verify_trouble">
            <p className="qs_verify_detail">Still waiting? Check that:</p>
            <ul>
              <li>the app is running and its browser console shows no errors,</li>
              <li>the code uses this project's API key and the rpcAddr shown above,</li>
              <li>it attaches the document {docKey}.</li>
            </ul>
          </div>
        )}
        {state.status === 'connected' && (
          <>
            <p className="qs_verify_detail">{connectedSentence(state.attached, state.counter, docKey)}</p>
            <div className="qs_verify_actions">
              <Button as="link" href={documentPath} outline size="sm">
                Open {docKey}
              </Button>
              <p className="qs_verify_hint">In {docKey}, Presences lists one entry per open tab.</p>
            </div>
          </>
        )}
        {state.status === 'error' && (
          <div className="qs_verify_actions">
            <p className="qs_verify_detail">{state.message}</p>
            <Button
              icon={<Icon type="repeat" />}
              outline
              size="sm"
              onClick={() => {
                // The button goes away while checking again; keep focus in the panel.
                panelRef.current?.focus();
                pollerRef.current?.retry();
              }}
            >
              Retry
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
