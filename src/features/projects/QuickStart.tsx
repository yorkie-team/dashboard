/*
 * Copyright 2025 The Yorkie Authors. All rights reserved.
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

import React, { ReactNode, useCallback, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import classNames from 'classnames';
import { useAppSelector } from 'app/hooks';
import { selectCurrentProject, selectProjectDetail } from './projectsSlice';
import { Icon, CodeBlock, CopyButton, Button } from 'components';
import {
  QUICK_START_DOC_KEY,
  QUICK_START_TRACKS,
  getQuickStartSteps,
  type QuickStartCode,
  type QuickStartTrack,
} from './quickStartSnippets';
import { QuickStartVerify } from './QuickStartVerify';

const TRACK_STORAGE_KEY = 'quickstart.track';
const PANEL_ID = 'quickstart-panel';

function tabId(track: QuickStartTrack) {
  return `quickstart-tab-${track}`;
}

function isTrack(value: string | null): value is QuickStartTrack {
  return QUICK_START_TRACKS.some((info) => info.track === value);
}

function loadTrack(): QuickStartTrack {
  try {
    const stored = window.localStorage.getItem(TRACK_STORAGE_KEY);
    if (isTrack(stored)) return stored;
  } catch {
    // Storage can be unavailable (private mode, blocked cookies); fall back to the first track.
  }
  return QUICK_START_TRACKS[0].track;
}

function saveTrack(track: QuickStartTrack) {
  try {
    window.localStorage.setItem(TRACK_STORAGE_KEY, track);
  } catch {
    // Not remembering the track is fine.
  }
}

/**
 * `TrackTabs` is the track switcher: an ARIA tablist with a roving tabindex.
 * Arrow keys, Home and End move focus and select the track at once.
 */
function TrackTabs({ track, onChange }: { track: QuickStartTrack; onChange: (track: QuickStartTrack) => void }) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = QUICK_START_TRACKS.length - 1;
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
        next = index === last ? 0 : index + 1;
        break;
      case 'ArrowLeft':
        next = index === 0 ? last : index - 1;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = last;
        break;
      default:
        return;
    }
    event.preventDefault();
    onChange(QUICK_START_TRACKS[next].track);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className="codeblock_navigator" role="tablist" aria-label="Choose how you build your app">
      {QUICK_START_TRACKS.map((info, index) => {
        const selected = info.track === track;
        return (
          <button
            key={info.track}
            ref={(el) => {
              tabRefs.current[index] = el;
            }}
            type="button"
            role="tab"
            id={tabId(info.track)}
            aria-selected={selected}
            aria-controls={PANEL_ID}
            tabIndex={selected ? 0 : -1}
            className={classNames('item', { is_active: selected })}
            onClick={() => onChange(info.track)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {info.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * `QuickStartCodeBlock` shows one snippet with the file it belongs in and a
 * copy button attached to its header. Until `ready` it shows a skeleton and
 * disables copying, so a snippet without the project's key is never copied.
 */
function QuickStartCodeBlock({ code, label, ready }: { code: QuickStartCode; label: string; ready: boolean }) {
  const isBash = code.language === 'bash';
  const regionLabel = `${code.file ?? label} code`;

  return (
    <div className={classNames('qs_code', { is_bash: isBash })}>
      <CopyButton value={ready ? code.code : ''} timeout={1500}>
        {({ copied, copy, error }) => (
          <>
            <div className="qs_code_head">
              <span className="qs_code_file">{code.file ?? (isBash ? 'Terminal' : '')}</span>
              <div className="qs_code_actions">
                {copied && !error && (
                  <span className="qs_code_status" aria-hidden="true">
                    <Icon type="check" />
                    Copied
                  </span>
                )}
                <Button
                  icon={<Icon type="copy" />}
                  outline
                  onClick={copy}
                  disabled={!ready}
                  aria-label={code.copyLabel}
                />
              </div>
            </div>
            {ready ? (
              <div className="codeblock" tabIndex={0} role="region" aria-label={regionLabel}>
                <CodeBlock.Code code={code.code} language={code.language} withLineNumbers={!isBash} />
              </div>
            ) : (
              <div className="codeblock qs_code_skeleton" aria-hidden="true">
                <span className="skeleton_bar" />
                <span className="skeleton_bar is_short" />
                <span className="skeleton_bar" />
              </div>
            )}
            {error && (
              <p className="qs_code_error" aria-hidden="true">
                Copy failed. Select the code and copy it manually.
              </p>
            )}
          </>
        )}
      </CopyButton>
    </div>
  );
}

// renderInlineCode shows the backtick-wrapped parts of a step description,
// such as commands and file names, as inline code.
function renderInlineCode(text: string): ReactNode {
  return text.split('`').map((part, index) => (index % 2 === 1 ? <code key={index}>{part}</code> : part));
}

export function QuickStart() {
  const { projectName } = useParams();
  const { project: detailProject } = useAppSelector(selectProjectDetail);
  const { project: currentProject } = useAppSelector(selectCurrentProject);
  // Show the project's key and watch its document only once the URL, the
  // loaded detail and the API client's project agree. While switching
  // projects, the detail still holds the previous project for a moment.
  const project =
    detailProject && detailProject.name === projectName && currentProject?.name === projectName
      ? detailProject
      : undefined;
  const [track, setTrack] = useState<QuickStartTrack>(loadTrack);
  const trackInfo = QUICK_START_TRACKS.find((info) => info.track === track) ?? QUICK_START_TRACKS[0];

  const changeTrack = useCallback((next: QuickStartTrack) => {
    setTrack(next);
    saveTrack(next);
  }, []);

  // Until the project loads there is no API key: the steps still render, but
  // their code stays a skeleton so `undefined` is never shown or copied.
  const apiKey = project?.publicKey;
  const steps = useMemo(
    () =>
      getQuickStartSteps(track, {
        rpcAddr: import.meta.env.VITE_API_ADDR,
        apiKey: apiKey ?? '',
        sdkVersion: import.meta.env.VITE_JS_SDK_VERSION,
      }),
    [track, apiKey],
  );
  const loaded = apiKey !== undefined;
  const serviceURL = import.meta.env.VITE_SERVICE_URL;

  return (
    <div className="init_area">
      <div className="qs_intro">
        <h3 className="qs_title">Add Yorkie to your app</h3>
        <p className="qs_lead">Follow these steps to build a counter that stays in sync across browser tabs.</p>
      </div>

      <TrackTabs track={track} onChange={changeTrack} />

      <div className="qs_panel" role="tabpanel" id={PANEL_ID} aria-labelledby={tabId(track)}>
        {trackInfo.summary && <p className="qs_summary">{trackInfo.summary}</p>}
        <ol className="qs_steps">
          {steps.map((step, index) => (
            <li key={step.id} className="qs_step">
              <span className="qs_step_num" aria-hidden="true">
                {index + 1}
              </span>
              <div className="qs_step_body">
                <h4 className="qs_step_title">{step.title}</h4>
                {step.description && <p className="qs_step_desc">{renderInlineCode(step.description)}</p>}
                {step.codes.map((code, codeIndex) => (
                  <QuickStartCodeBlock key={`${step.id}-${codeIndex}`} code={code} label={step.title} ready={loaded} />
                ))}
              </div>
            </li>
          ))}
          <li className="qs_step">
            <span className="qs_step_num" aria-hidden="true">
              {steps.length + 1}
            </span>
            <div className="qs_step_body">
              {project ? (
                <QuickStartVerify projectName={project.name} docKey={QUICK_START_DOC_KEY} />
              ) : (
                <div className="qs_code_skeleton is_plain" aria-hidden="true">
                  <span className="skeleton_bar is_short" />
                </div>
              )}
            </div>
          </li>
        </ol>
      </div>

      <div className="qs_next">
        <h4 className="qs_next_title">Next steps</h4>
        <ul className="qs_next_list">
          <li>
            <a
              href={`${serviceURL}${trackInfo.docsPath}`}
              className="page_link icon_link"
              target="_blank"
              rel="noreferrer"
            >
              {trackInfo.docsLabel}
            </a>
          </li>
          <li>
            <a
              href={`${serviceURL}/docs/getting-started/with-android-sdk`}
              className="page_link icon_link"
              target="_blank"
              rel="noreferrer"
            >
              Android guide
            </a>
          </li>
          <li>
            <a
              href={`${serviceURL}/docs/getting-started/with-ios-sdk`}
              className="page_link icon_link"
              target="_blank"
              rel="noreferrer"
            >
              iOS guide
            </a>
          </li>
          <li>
            <a href={`${serviceURL}/examples`} className="page_link icon_link" target="_blank" rel="noreferrer">
              Examples
            </a>
          </li>
          {project && (
            <li>
              <Link to={`/projects/${encodeURIComponent(project.name)}/apikeys`} className="page_link">
                API keys
              </Link>
            </li>
          )}
        </ul>
        <p className="qs_next_note">
          The key in these snippets is this project&apos;s public key. It is safe to ship in client code.
        </p>
      </div>
    </div>
  );
}
