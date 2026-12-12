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
import { getQuickStartSteps, QUICK_START_DOC_KEY, QUICK_START_TRACKS, QuickStartTrack } from './quickStartSnippets';

const ctx = { rpcAddr: 'https://rpc.example.com', apiKey: 'pub-key-123', sdkVersion: '9.8.7' };
const tracks: Array<QuickStartTrack> = ['js', 'react', 'script'];

function codeOf(track: QuickStartTrack, file: string): string {
  const code = getQuickStartSteps(track, ctx)
    .flatMap((step) => step.codes)
    .find((c) => c.file === file);
  if (!code) throw new Error(`${track} has no ${file}`);
  return code.code;
}

describe('getQuickStartSteps', () => {
  it.each(tracks)('fills every step of the %s track', (track) => {
    const steps = getQuickStartSteps(track, ctx);
    expect(steps.length).toBeGreaterThan(0);
    expect(new Set(steps.map((s) => s.id)).size).toBe(steps.length);
    for (const step of steps) {
      expect(step.title).not.toBe('');
      expect(step.description).not.toBe('');
      expect(step.codes.length).toBeGreaterThan(0);
      for (const code of step.codes) {
        expect(code.code.trim()).not.toBe('');
        expect(code.copyLabel).not.toBe('');
      }
    }
  });

  it.each(tracks)('connects the %s track to the project and the shared doc key', (track) => {
    const all = getQuickStartSteps(track, ctx)
      .flatMap((s) => s.codes)
      .map((c) => c.code)
      .join('\n');
    expect(all).toContain(`'${ctx.rpcAddr}'`);
    expect(all).toContain(`'${ctx.apiKey}'`);
    expect(all).toContain(`'${QUICK_START_DOC_KEY}'`);
    expect(all).not.toContain('my-first-document');
    expect(all).not.toContain('deactivate');
    expect(all).toContain('counter');
    expect(all).toContain("'person' : 'people'} here");
  });

  it('installs the right package for each npm track', () => {
    expect(getQuickStartSteps('js', ctx)[0].codes[0].code).toBe('npm install @yorkie-js/sdk');
    expect(getQuickStartSteps('react', ctx)[0].codes[0].code).toBe('npm install @yorkie-js/react');
  });

  it('puts the markup the js code looks up into index.html', () => {
    const markup = codeOf('js', 'index.html');
    const main = codeOf('js', 'src/main.ts');
    for (const id of ['counter', 'people']) {
      expect(markup).toContain(`id="${id}"`);
      expect(main).toContain(`'#${id}'`);
    }
  });

  it('uses the provider-free hook in the react track', () => {
    const app = codeOf('react', 'src/App.tsx');
    expect(app).toContain("from '@yorkie-js/react'");
    expect(app).toContain('useYorkieDoc');
    expect(app).toContain('export default function App');
  });

  it('pins the CDN script to the SDK version in a complete page', () => {
    const html = codeOf('script', 'index.html');
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('https://cdn.jsdelivr.net/npm/@yorkie-js/sdk@9.8.7/dist/yorkie-js-sdk.js');
    expect(html).toContain('id="counter"');
    expect(html).toContain('id="people"');
  });
});

describe('QUICK_START_TRACKS', () => {
  it('describes who should pick each track', () => {
    expect(QUICK_START_TRACKS.map((t) => t.track)).toEqual(tracks);
    for (const info of QUICK_START_TRACKS) {
      expect(info.summary).not.toBe('');
    }
  });
});
