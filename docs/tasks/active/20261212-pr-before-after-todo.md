**Created**: 2026-12-12

# Before → After screenshots for UI pull requests

UI PRs carried no screenshots, so a reviewer had to run the branch to see
the change. Make a Before → After pair a standing rule for UI changes, with a
script that shoots, composes and publishes the images.

## Plan

- [x] `scripts/capture-before-after.mjs`: `shoot` (log in to a local Yorkie
      server, open a route, save a PNG), `compose` (one PNG per pair),
      `publish` (orphan commit on `assets/pr-<n>`, prints the Markdown)
- [x] `playwright` as a devDependency; `PLAYWRIGHT_CHROMIUM_EXECUTABLE` for a
      Chromium build other than the one Playwright expects
- [x] `CLAUDE.md` section, PR template item, `CONTRIBUTING.md` line,
      `/.captures` in `.gitignore`
- [x] `npm run build && npm run test`
- [x] Shoot, compose and publish end to end against a local in-memory server;
      the sample pair goes into this PR's body
