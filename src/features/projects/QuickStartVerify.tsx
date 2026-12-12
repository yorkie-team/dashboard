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
import { useAppSelector } from 'app/hooks';
import { getDocument } from 'api';
import { Button, Icon } from 'components';
import { selectProjectDetail } from './projectsSlice';
import { createVerifyPoller, VerifyPoller, VerifyState } from './quickStartVerifyState';

// statusLine is the short line announced to screen readers on each change.
function statusLine(state: VerifyState, docKey: string): string {
  switch (state.status) {
    case 'checking':
      return '';
    case 'waiting':
      return 'Waiting for your app to connect…';
    case 'connected':
      return state.online > 0 ? 'Connected' : 'Not open anywhere right now';
    case 'error':
      return `Could not check for ${docKey}`;
  }
}

function onlineSentence(state: Extract<VerifyState, { status: 'connected' }>, docKey: string): string {
  const people = state.online === 1 ? '1 person is' : `${state.online} people are`;
  if (state.online === 0) {
    return `${docKey} exists, but no app has it open. Open your app again to see it here.`;
  }
  return state.hasData
    ? `${people} online now, and ${docKey} has data.`
    : `${people} online now. Click the button to write the first change.`;
}

// QuickStartVerify is the last Quick Start step. It watches the project for
// the Quick Start document and tells the user when their app has connected.
export function QuickStartVerify({ projectName, docKey }: { projectName: string; docKey: string }) {
  const { project } = useAppSelector(selectProjectDetail);
  const [state, setState] = useState<VerifyState>({ status: 'checking' });
  const pollerRef = useRef<VerifyPoller | null>(null);

  // Project-scoped calls go to the project the API client points at, which
  // switches when the project detail loads. Wait for it so the first request
  // does not ask the previous project.
  const ready = project?.name === projectName;

  useEffect(() => {
    setState({ status: 'checking' });
    if (!ready) return;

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
  }, [projectName, docKey, ready]);

  const documentPath = `/projects/${encodeURIComponent(projectName)}/documents/${encodeURIComponent(docKey)}`;

  return (
    <div className="qs_verify">
      <h4 className="qs_step_title">See it live</h4>
      <p className="qs_step_desc">
        Run the app, then open it in two browser tabs. Click the button in one and watch the other.
      </p>
      <div className="qs_verify_panel" data-status={state.status}>
        <p className="qs_verify_status">
          <span className="qs_verify_dot" aria-hidden="true" />
          <span role="status" aria-live="polite">
            {statusLine(state, docKey)}
          </span>
        </p>
        {state.status === 'waiting' && (
          <p className="qs_verify_detail">This updates by itself as soon as your app opens {docKey}.</p>
        )}
        {state.status === 'connected' && (
          <>
            <p className="qs_verify_detail">{onlineSentence(state, docKey)}</p>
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
            <Button icon={<Icon type="repeat" />} outline size="sm" onClick={() => pollerRef.current?.retry()}>
              Retry
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
