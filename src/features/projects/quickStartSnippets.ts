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

// QUICK_START_DOC_KEY is the document every Quick Start snippet attaches to.
// It matches the key used by the getting-started guides on yorkie.dev.
export const QUICK_START_DOC_KEY = 'my-doc';

export type QuickStartTrack = 'js' | 'react' | 'script';

export type QuickStartCode = {
  // file names the file the code goes into, e.g. `index.html`, `src/main.ts`.
  file?: string;
  code: string;
  language: 'bash' | 'javascript' | 'typescript' | 'tsx' | 'markup';
  // copyLabel is the accessible name of the copy button.
  copyLabel: string;
};

export type QuickStartStep = {
  id: string;
  title: string;
  // description may wrap code, file names and tags in backticks; the page
  // renders those parts as inline code.
  description: string;
  codes: Array<QuickStartCode>;
};

export type QuickStartTrackInfo = {
  track: QuickStartTrack;
  label: string;
  // summary says in one line who should pick this track.
  summary: string;
  docsPath: string;
  // docsLabel names the guide docsPath points to.
  docsLabel: string;
};

export type QuickStartContext = {
  rpcAddr: string;
  apiKey: string;
  sdkVersion: string;
};

export const QUICK_START_TRACKS: Array<QuickStartTrackInfo> = [
  {
    track: 'js',
    label: 'JavaScript',
    summary: 'For a TypeScript or JavaScript app built with npm, such as Vite',
    docsPath: '/docs/getting-started/with-js-sdk',
    docsLabel: 'JavaScript guide',
  },
  {
    track: 'react',
    label: 'React',
    summary: 'For a React app, using the useYorkieDoc hook',
    docsPath: '/docs/getting-started/with-react',
    docsLabel: 'React guide',
  },
  {
    track: 'script',
    label: '<script> tag',
    summary: 'For a quick try with a single HTML file and no build step',
    docsPath: '/docs/getting-started/with-js-sdk',
    docsLabel: 'JavaScript guide',
  },
];

const MARKUP = `<button id="counter">count is 0</button>
<p id="people">Connecting...</p>`;

function jsSteps({ rpcAddr, apiKey }: QuickStartContext): Array<QuickStartStep> {
  const main = `import yorkie, { Counter } from '@yorkie-js/sdk';

const button = document.querySelector<HTMLButtonElement>('#counter')!;
const people = document.querySelector<HTMLParagraphElement>('#people')!;

async function main() {
  const client = new yorkie.Client({
    rpcAddr: '${rpcAddr}',
    apiKey: '${apiKey}',
  });
  await client.activate();

  const doc = new yorkie.Document<{ counter: Counter }>('${QUICK_START_DOC_KEY}');
  await client.attach(doc, { initialRoot: { counter: new Counter(0) } });

  const render = () => {
    button.textContent = \`count is \${doc.getRoot().counter.getValue()}\`;
    const count = doc.getPresences().length;
    people.textContent = \`\${count} \${count === 1 ? 'person' : 'people'} here\`;
  };
  doc.subscribe(render);
  doc.subscribe('presence', render);
  render();

  button.addEventListener('click', () => {
    doc.update((root) => root.counter.increase(1));
  });
}

main();`;

  return [
    {
      id: 'js-install',
      title: 'Install the SDK',
      description:
        'Run this in the root folder of your web project, for example one created with `npm create vite@latest -- --template vanilla-ts`.',
      codes: [{ code: 'npm install @yorkie-js/sdk', language: 'bash', copyLabel: 'Copy install command' }],
    },
    {
      id: 'js-markup',
      title: 'Add the markup',
      description:
        'Put these two elements inside the `<body>` of `index.html`, in place of `<div id="app"></div>` if it is there.',
      codes: [{ file: 'index.html', code: MARKUP, language: 'markup', copyLabel: 'Copy index.html markup' }],
    },
    {
      id: 'js-connect',
      title: 'Connect to Yorkie',
      description:
        'Replace the contents of `src/main.ts` with this code, which shares a counter and shows who is here.',
      codes: [{ file: 'src/main.ts', code: main, language: 'typescript', copyLabel: 'Copy src/main.ts' }],
    },
  ];
}

function reactSteps({ rpcAddr, apiKey }: QuickStartContext): Array<QuickStartStep> {
  const app = `import { Counter, useYorkieDoc } from '@yorkie-js/react';

const options = {
  rpcAddr: '${rpcAddr}',
  initialRoot: { counter: new Counter(0) },
};

export default function App() {
  const { root, presences, update, loading, error } = useYorkieDoc<{ counter: Counter }>(
    '${apiKey}',
    '${QUICK_START_DOC_KEY}',
    options,
  );

  if (loading) return <p>Connecting...</p>;
  if (error) return <p>Error: {error.message}</p>;

  return (
    <>
      <button onClick={() => update((root) => root.counter.increase(1))}>
        count is {String(root.counter.getValue())}
      </button>
      <p>
        {presences.length} {presences.length === 1 ? 'person' : 'people'} here
      </p>
    </>
  );
}`;

  return [
    {
      id: 'react-install',
      title: 'Install the SDK',
      description:
        'Run this in the root folder of your React project, for example one created with `npm create vite@latest -- --template react-ts`.',
      codes: [{ code: 'npm install @yorkie-js/react', language: 'bash', copyLabel: 'Copy install command' }],
    },
    {
      id: 'react-connect',
      title: 'Connect to Yorkie',
      description:
        'Replace the contents of `src/App.tsx` with this component, which shares a counter and shows who is here.',
      codes: [{ file: 'src/App.tsx', code: app, language: 'tsx', copyLabel: 'Copy src/App.tsx' }],
    },
  ];
}

function scriptSteps({ rpcAddr, apiKey, sdkVersion }: QuickStartContext): Array<QuickStartStep> {
  const html = `<!DOCTYPE html>
<html>
  <body>
    <button id="counter">count is 0</button>
    <p id="people">Connecting...</p>

    <script src="https://cdn.jsdelivr.net/npm/@yorkie-js/sdk@${sdkVersion}/dist/yorkie-js-sdk.js"></script>
    <script>
      const button = document.getElementById('counter');
      const people = document.getElementById('people');

      async function main() {
        const client = new yorkie.Client({
          rpcAddr: '${rpcAddr}',
          apiKey: '${apiKey}',
        });
        await client.activate();

        const doc = new yorkie.Document('${QUICK_START_DOC_KEY}');
        await client.attach(doc, { initialRoot: { counter: new yorkie.Counter(0) } });

        const render = () => {
          button.textContent = \`count is \${doc.getRoot().counter.getValue()}\`;
          const count = doc.getPresences().length;
          people.textContent = \`\${count} \${count === 1 ? 'person' : 'people'} here\`;
        };
        doc.subscribe(render);
        doc.subscribe('presence', render);
        render();

        button.addEventListener('click', () => {
          doc.update((root) => root.counter.increase(1));
        });
      }

      main();
    </script>
  </body>
</html>`;

  return [
    {
      id: 'script-page',
      title: 'Create the page',
      description:
        'Save this as `index.html` and open it in your browser. It loads the SDK from a CDN, so there is nothing to install.',
      codes: [{ file: 'index.html', code: html, language: 'markup', copyLabel: 'Copy index.html' }],
    },
  ];
}

// getQuickStartSteps returns the steps of a track that come before the
// Verify step, with the project's rpcAddr, public API key and SDK version
// filled in. Every track builds the same demo: a counter button stored in
// the shared document `my-doc` and a live count of the people on the page.
export function getQuickStartSteps(track: QuickStartTrack, ctx: QuickStartContext): Array<QuickStartStep> {
  switch (track) {
    case 'js':
      return jsSteps(ctx);
    case 'react':
      return reactSteps(ctx);
    case 'script':
      return scriptSteps(ctx);
  }
}
