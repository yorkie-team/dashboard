**Created**: 2026-12-07

# Show why a provider login failed

A failed GitHub or external provider login left the browser on the server's
plain-text error page. The server now sends the browser back to the dashboard
with `login_error=<code>` (yorkie `fix/github-callback-error-redirect`), and
the login page has to say what went wrong.

## Plan

- [x] `features/users/loginError.ts`: a message per server code
      (`busy`, `invalid_state`, `rejected`, `invalid_username`,
      `username_taken`, `provider_error`, `server_error`) and a general one
      for a code it does not know; spec
- [x] `App.tsx`: the root keeps the query when it redirects to `/login`,
      since the server sends the browser to the dashboard root
- [x] `LoginPage.tsx`: the message above the sign-in options, in the look of
      an input error (alert icon and a red line); dropped once the user
      switches to the username form
- [x] `npm run build && npm run test`; checked in the browser, light and dark
