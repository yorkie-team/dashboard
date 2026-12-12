**Created**: 2026-12-12

# Lessons: Before → After screenshots for UI pull requests

## Notes

- Signing in calls `/auth/login` through the browser context's request
  client. It shares the cookie jar with the page, so the `yorkie_session`
  cookie (HttpOnly, Secure, SameSite=Strict) reaches the dev server's page on
  another localhost port. Chromium accepts a Secure cookie over plain
  `http://localhost`. Going through the login form would make "before" and
  "after" depend on the login page's markup, which a UI PR may change.
- The API address comes from Vite's own `loadEnv`, so the script logs in to
  the same server the dev server talks to. A mismatch shows up as a redirect
  to `/login`, which `shoot` reports.
- Wait for `load`, not `networkidle`: the Yorkie watch streams never let the
  network go idle.
- Desktop pairs side by side are 2,900px wide and shrink to a third in a PR
  body, so `compose` stacks landscape shots and keeps phone shots side by
  side.
- Playwright 1.65.1 expects Chromium build 1255. A different cached build
  works through `PLAYWRIGHT_CHROMIUM_EXECUTABLE`.
- A local `yorkie server` on a non-8080 port needs `--backend-gateway-addr`
  and `--backend-rpc-addr` set to the same port; both default to
  `localhost:8080`.
