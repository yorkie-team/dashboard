/*
 * Copyright 2022 The Yorkie Authors. All rights reserved.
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

import { useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { LoginForm } from 'features/users';
import { useAuthProviders } from 'features/users/useAuthProviders';
import { LOGIN_ERROR_PARAM, loginErrorMessage } from 'features/users/loginError';
import { AuthLocationState, LOGIN_NOTICE_PARAM, loginNoticeMessage, readAuthState } from 'features/users/authRedirect';
import { PageTemplate } from './PageTemplate';
import { Icon, Button } from 'components';

export function LoginPage() {
  const { status, passwordLogin, providers } = useAuthProviders();
  const location = useLocation();
  const authState = readAuthState(location.state);
  const [searchParams, setSearchParams] = useSearchParams();
  // Right after signing up, the user signs in with the new username.
  const [withUsername, setWithUsername] = useState(!!authState.username);
  const loaded = status === 'loaded';
  const hasProviders = providers.length > 0;
  const showForm = loaded && passwordLogin && (withUsername || !hasProviders);
  const errorMessage = loginErrorMessage(searchParams.get(LOGIN_ERROR_PARAM));
  const noticeMessage = !errorMessage && loginNoticeMessage(authState.notice ?? searchParams.get(LOGIN_NOTICE_PARAM));
  // Signing up keeps the page to go back to, so an invite link still works.
  const signupState: AuthLocationState = { from: authState.from };

  // The error of a provider login belongs to the provider options. Once the
  // user switches to a username instead, it is dropped, so that it is not read
  // as an error of the form and does not come back with the options. With no
  // provider listed, the form is all there is, so the error shows above it.
  const signInWithUsername = () => {
    setWithUsername(true);
    if (searchParams.has(LOGIN_ERROR_PARAM)) {
      const next = new URLSearchParams(searchParams);
      next.delete(LOGIN_ERROR_PARAM);
      setSearchParams(next, { replace: true });
    }
  };

  return (
    <PageTemplate className="login_page">
      <Icon type="logo3d" className="icon_logo" fill />
      <h2 className="title">Sign in to Yorkie</h2>
      <p className={noticeMessage ? 'login_notice' : 'blind'} role="status">
        {noticeMessage}
      </p>
      {errorMessage && (
        <div className="input_guide login_error" role="alert">
          <Icon type="input" />
          <p className="input_guide_desc">Sign-in failed. {errorMessage}</p>
        </div>
      )}
      {loaded && !showForm && hasProviders && (
        <div className="box_signin">
          {providers.map((provider) => (
            <Button
              key={provider.loginPath}
              as="link"
              href={`${import.meta.env.VITE_API_ADDR}${provider.loginPath}`}
              icon={<Icon type={provider.loginPath === '/auth/github/login' ? 'github' : 'key'} className="large" />}
              className="gray800"
              outline
            >
              Sign in with {provider.displayName}
            </Button>
          ))}
          {passwordLogin && (
            <Button onClick={signInWithUsername} outline>
              Sign in with Username
            </Button>
          )}
        </div>
      )}

      {showForm && (
        <>
          <LoginForm username={authState.username} />
          {hasProviders && (
            <Button.Box fullWidth style={{ marginTop: '1rem' }}>
              <Button
                icon={<Icon type="arrowBack" />}
                onClick={() => setWithUsername(false)}
                outline
                className="signin_other"
              >
                Other sign in options
              </Button>
            </Button.Box>
          )}
        </>
      )}
      {loaded && passwordLogin && (
        <div className="box_bottom">
          <Button.Box fullWidth>
            <Link to="/signup" state={signupState} className="btn btn_line">
              <span className="text">Sign up</span>
            </Link>
          </Button.Box>
        </div>
      )}
    </PageTemplate>
  );
}
