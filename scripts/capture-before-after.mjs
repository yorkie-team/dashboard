#!/usr/bin/env node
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

/**
 * Before → After captures for a pull request that changes the dashboard UI.
 *
 *   shoot    Sign in to a local Yorkie server, open a dashboard route and
 *            save a PNG. Run it before editing for "before" and on the
 *            branch for "after".
 *   compose  Put each before/after pair in one PNG.
 *   publish  Push the composed PNGs to an `assets/pr-<n>` branch (never the
 *            PR branch) and print the Markdown to paste into the PR body.
 *
 *   node scripts/capture-before-after.mjs shoot \
 *     --path /projects --out .captures/before/projects.png
 *   node scripts/capture-before-after.mjs compose \
 *     --out .captures/pr --pair "Projects|.captures/before/projects.png|.captures/after/projects.png"
 *   node scripts/capture-before-after.mjs publish --pr 354 --dir .captures/pr [--dry-run]
 *
 * The default viewport is a 1440×900 desktop window at 1x: the dashboard is
 * an admin tool used on a laptop or desktop. Pass `--phone` for 393×659, an
 * iPhone 16 with Safari's toolbars showing, when the change touches the
 * narrow layout. `--width`, `--height` and `--scale` (device pixel ratio)
 * override either size. `compose` puts phone pairs side by side and stacks
 * desktop pairs, Before above After, so a desktop shot stays readable at the
 * width of a PR body.
 *
 * `shoot` signs in by calling the server's `/auth/login` with `--username`
 * and `--password` (default `admin`/`admin`, the default admin of
 * `yorkie server`); the session cookie lands in the browser before the page
 * opens. The server is `--api`, else `VITE_API_ADDR` as Vite resolves it
 * for development (environment, then `.env*` files): the same server the
 * dev server talks to. `--base` is the dev server's URL including
 * `/dashboard` (default `http://localhost:5173/dashboard`). Pass
 * `--anonymous` to shoot signed out, e.g. the login page. Local development
 * only: never point it at a shared server.
 *
 * `--theme light|dark` stores that theme as the app's setting and emulates
 * the color scheme. `--steps` names a module whose default export
 * `async (page) => {}` runs after the page settles: open the dialog or menu
 * under test there, or wait for data to show.
 *
 * Chromium comes from `npx playwright install chromium`. To use another
 * build, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to its executable.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  const args = { pair: [] };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i].replace(/^--/, '');
    const next = argv[i + 1];
    // A bare flag (`--dry-run`) is `true`; anything else takes the next word.
    const value = next === undefined || next.startsWith('--') ? true : next;
    if (value !== true) i++;
    if (key === 'pair') args.pair.push(value);
    else args[key] = value;
  }
  return args;
}

async function launch() {
  const { chromium } = await import('playwright');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined;
  try {
    return await chromium.launch({ executablePath });
  } catch (err) {
    throw new Error(
      `${err.message}\nInstall Chromium with \`npx playwright install chromium\`, ` +
        'or set PLAYWRIGHT_CHROMIUM_EXECUTABLE to a Chromium executable.',
    );
  }
}

/** The Yorkie server the dev server talks to, as Vite resolves it. */
async function apiAddr(args) {
  if (typeof args.api === 'string') return args.api;
  const { loadEnv } = await import('vite');
  const addr = loadEnv('development', repoRoot, 'VITE_').VITE_API_ADDR;
  if (!addr) throw new Error('VITE_API_ADDR is not set; pass --api');
  return addr;
}

async function shoot(args) {
  if (typeof args.path !== 'string' || typeof args.out !== 'string') {
    throw new Error('shoot needs --path and --out');
  }
  const base = (typeof args.base === 'string' ? args.base : 'http://localhost:5173/dashboard').replace(/\/$/, '');
  const phone = args.phone === true;
  const size = (key, fallback) => {
    const value = Number(args[key] ?? fallback);
    // A bare `--width` parses as `true`, which Number() turns into 1.
    if (!Number.isInteger(value) || value < 100) {
      throw new Error(`--${key} needs a pixel size, got ${args[key]}`);
    }
    return value;
  };
  const width = size('width', phone ? 393 : 1440);
  const height = size('height', phone ? 659 : 900);
  const scale = Number(args.scale ?? (phone ? 3 : 1));
  if (!(scale >= 1 && scale <= 4)) {
    throw new Error(`--scale needs a pixel ratio from 1 to 4, got ${args.scale}`);
  }
  const theme = args.theme;
  if (theme !== undefined && theme !== 'light' && theme !== 'dark') {
    throw new Error(`--theme needs light or dark, got ${theme}`);
  }

  const { devices } = await import('playwright');
  const browser = await launch();
  try {
    // The iPhone descriptor brings touch, `isMobile` and the user agent; its
    // `defaultBrowserType` is dropped so it runs on Chromium.
    const { defaultBrowserType: _, ...iphone } = devices['iPhone 15'];
    const context = await browser.newContext({
      ...(phone ? { ...iphone, screen: { width, height: Math.max(852, height) } } : {}),
      viewport: { width, height },
      deviceScaleFactor: scale,
      ...(theme ? { colorScheme: theme } : {}),
    });
    if (theme) {
      // `usersSlice` reads the theme from this key before the system scheme.
      await context.addInitScript((value) => {
        try {
          localStorage.setItem('theme', value);
        } catch {
          // Storage blocked: the emulated color scheme still applies.
        }
      }, theme);
    }

    if (args.anonymous !== true) {
      // The context's request client shares the browser's cookie jar, so the
      // session cookie the server sets is what the page sends from then on.
      const api = (await apiAddr(args)).replace(/\/$/, '');
      const username = typeof args.username === 'string' ? args.username : 'admin';
      const password = typeof args.password === 'string' ? args.password : 'admin';
      const res = await context.request.post(`${api}/auth/login`, { data: { username, password } });
      if (!res.ok()) {
        throw new Error(`logging in as ${username} at ${api} answered ${res.status()}; check --username/--password`);
      }
    }

    const page = await context.newPage();
    // `load`, not `networkidle`: the Yorkie watch streams keep the network busy.
    await page.goto(base + args.path, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    if (args.anonymous !== true && new URL(page.url()).pathname.endsWith('/login')) {
      throw new Error(`${args.path} sent the browser to the login page; is --api the dev server's server?`);
    }
    if (typeof args.steps === 'string') {
      const steps = await import(pathToFileURL(path.resolve(args.steps)).href);
      await steps.default(page);
      await page.waitForTimeout(500);
    }
    fs.mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
    await page.screenshot({ path: args.out });
    console.log(`wrote ${args.out} (${width}×${height} @${scale}x)`);
  } finally {
    await browser.close();
  }
}

/** Width and height from the PNG header. */
function pngSize(file) {
  const buf = fs.readFileSync(file);
  if (buf.toString('latin1', 1, 4) !== 'PNG') throw new Error(`${file} is not a PNG`);
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

async function compose(args) {
  if (typeof args.out !== 'string' || args.pair.length === 0) {
    throw new Error('compose needs --out and at least one --pair "Title|before|after"');
  }
  fs.mkdirSync(args.out, { recursive: true });
  const browser = await launch();
  try {
    for (const [index, spec] of args.pair.entries()) {
      const [title, before, after] = spec.split('|');
      if (!title || !before || !after) throw new Error(`--pair needs "Title|before|after", got ${spec}`);
      const { width, height } = pngSize(before);
      // Phone shots sit side by side at the phone's CSS width, drawn at 2x so
      // they stay sharp. Desktop shots stack at up to 1440 CSS pixels.
      const portrait = height > width;
      const cell = portrait ? 393 : Math.min(width, 1440);
      const page = await browser.newPage({
        viewport: { width: 400, height: 100 },
        deviceScaleFactor: portrait ? 2 : 1,
      });
      const dataUrl = (f) => `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`;
      const frame = (label, file, color) => `
        <figure style="margin:0;width:${cell}px">
          <figcaption style="color:${color};padding:0 0 6px">${label}</figcaption>
          <img src="${dataUrl(file)}" style="width:${cell}px;display:block;border:1px solid #d4d4d8">
        </figure>`;
      await page.setContent(`
        <body style="margin:0;font:600 15px system-ui;background:#f4f4f5">
          <div style="display:inline-flex;flex-direction:${portrait ? 'row' : 'column'};gap:12px;padding:12px">
            ${frame('Before', before, '#b91c1c')}${frame('After', after, '#15803d')}
          </div>
        </body>`);
      const slug = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const out = path.join(args.out, `${String(index + 1).padStart(2, '0')}-${slug}.png`);
      await page.locator('body > div').screenshot({ path: out });
      fs.writeFileSync(`${out}.title`, title);
      await page.close();
      console.log(`wrote ${out}`);
    }
  } finally {
    await browser.close();
  }
}

function publish(args) {
  if (!/^\d+$/.test(String(args.pr)) || typeof args.dir !== 'string') {
    throw new Error('publish needs --pr <number> and --dir');
  }
  const git = (...a) => execFileSync('git', a, { cwd: repoRoot, encoding: 'utf8' }).trim();
  const files = fs
    .readdirSync(args.dir)
    .filter((f) => f.endsWith('.png'))
    .sort();
  if (files.length === 0) throw new Error(`no PNGs in ${args.dir}`);
  // Built with plumbing so nothing is checked out: an orphan commit holding
  // only `pr-<n>/*.png`, pushed to its own branch. The PR branch stays free
  // of binaries; the PR body links into this branch, so it outlives the merge.
  const entries = files
    .map((f) => `100644 blob ${git('hash-object', '-w', path.resolve(args.dir, f))}\t${f}`)
    .join('\n');
  const mktree = (input) => execFileSync('git', ['mktree'], { cwd: repoRoot, input, encoding: 'utf8' }).trim();
  const tree = mktree(`040000 tree ${mktree(`${entries}\n`)}\tpr-${args.pr}\n`);
  const commit = git('commit-tree', tree, '-m', `Before/after screenshots for PR #${args.pr}`);
  const remote = typeof args.remote === 'string' ? args.remote : 'origin';
  if (args['dry-run']) console.error(`dry run: would push ${commit} to ${remote} assets/pr-${args.pr}`);
  else git('push', '--force', remote, `${commit}:refs/heads/assets/pr-${args.pr}`);

  const slug = git('remote', 'get-url', remote)
    .replace(/^.*github\.com[:/]/, '')
    .replace(/\.git$/, '');
  const raw = `https://raw.githubusercontent.com/${slug}/assets/pr-${args.pr}/pr-${args.pr}`;
  const lines = ['## Before → After', '', 'Desktop viewport, 1440×900, unless noted.', ''];
  for (const f of files) {
    const titleFile = path.resolve(args.dir, `${f}.title`);
    const title = fs.existsSync(titleFile) ? fs.readFileSync(titleFile, 'utf8') : f;
    lines.push(`### ${title}`, '', `<img src="${raw}/${f}" alt="${title}: before and after">`, '');
  }
  console.log(lines.join('\n'));
}

const [command, ...rest] = process.argv.slice(2);
const commands = { shoot, compose, publish };
if (!commands[command]) {
  console.error('usage: capture-before-after.mjs <shoot|compose|publish> [--options]');
  process.exit(2);
}
await commands[command](parseArgs(rest));
