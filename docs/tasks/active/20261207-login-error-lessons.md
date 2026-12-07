**Created**: 2026-12-07

# Lessons: show why a provider login failed

## Notes

- A first version drew the message in a pink box under the title; it did not
  match the page. The input error style (`input_guide` with the `input` icon)
  is the one the login form already uses, so the message reuses it.
- Kept on the username form, the message sat above "Username is required" and
  "Password is required" and read as an error of the form, so switching to the
  form drops `login_error` from the URL. Going back to the other options then
  does not bring it back.
- With no provider listed, the form is all the page shows, so the message is
  shown above the form.

## Self review

One pass over the diff with the server branch. No blocking findings; the
no-provider case above came from it.

- `npm run lint` does not run in this repository (ESLint 9 with an
  `.eslintrc` config); left as is.
