# Yorkie Dashboard

Admin dashboard for managing Yorkie projects, documents, API keys, and schemas. React 18 + Vite + Redux Toolkit + ConnectRPC.

## Development Commands

```sh
npm install           # Install dependencies
npm run dev           # Vite dev server (http://localhost:3000/dashboard/)
npm run build         # TypeScript check + Vite build
npm run test          # Run Vitest tests
npm run build:proto   # Generate protobuf TypeScript via buf
```

## After Making Changes

Always run before submitting:
```sh
npm run build && npm run test
```

## Language

Write code comments, docs, commit messages, and PRs in English.

## UI Changes: Before → After

A PR that changes what a page shows (layout, styles, copy, components) puts
a Before → After pair per affected screen in its body. Logic-only changes
skip this. The script is `scripts/capture-before-after.mjs`; its header lists
every option.

- Run a local in-memory `yorkie server` and `npm run dev` against it. Never
  shoot against a shared server: `shoot` logs in with `--username` and
  `--password` (default `admin`/`admin`).
- First time only: `npx playwright install chromium`.
- Shoot "before" before editing (or from a `main` worktree), and "after" on
  the branch. Default viewport is desktop 1440×900; add a `--phone` pair
  (393×659) when the change touches the narrow layout.
- Publish once the PR number exists. Images go to an `assets/pr-<n>` branch,
  never the PR branch; keep that branch after merge since the body links it.

```sh
node scripts/capture-before-after.mjs shoot --path /projects --out .captures/before/projects.png
node scripts/capture-before-after.mjs shoot --path /projects --out .captures/after/projects.png
node scripts/capture-before-after.mjs compose --out .captures/pr \
  --pair "Projects|.captures/before/projects.png|.captures/after/projects.png"
node scripts/capture-before-after.mjs publish --pr <n> --dir .captures/pr   # prints the Markdown
```

## Project Docs

- **Design docs**: `docs/design/` for architectural context. New docs use [TEMPLATE.md](docs/design/TEMPLATE.md).
- **Task tracking**: `docs/tasks/active/` for in-progress, `docs/tasks/archive/` for completed. Use `YYYYMMDD-<slug>-{todo,lessons}.md` pairs.
- **Setup**: Run `bash scripts/setup.sh` to enable commit message validation hook.

## Gotchas

- Base URL is `/dashboard` (set in Vite config) — all routes are nested under this path
- Apache 2.0 license header required on all source files
- Prettier: 120 chars, single quotes, trailing commas, 2-space indent
- ESLint includes spellcheck plugin — watch for false positives on domain terms
- Feature-based organization: each feature has its own Redux slice under `src/features/`
- Components use compound pattern (e.g., `Button.Box`)
- Generated protobuf code lives in `src/api/yorkie/v1/`
- Environment variables must be prefixed with `VITE_`
