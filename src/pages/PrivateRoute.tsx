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

import { useEffect, useRef } from 'react';
import { Outlet, useHref, useNavigate, useLocation } from 'react-router-dom';

import { useAppSelector, useAppDispatch } from 'app/hooks';
import { fetchMe, selectUsers } from 'features/users/usersSlice';
import { AuthLocationState, LOGIN_NOTICE_PARAM } from 'features/users/authRedirect';

export function PrivateRoute() {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const location = useLocation();
  const loginHref = useHref('/login');
  const { isAuthenticated, logout, fetchMe: fetchMeState } = useAppSelector(selectUsers);

  // A user who was signed in and is not anymore, without signing out, lost
  // the session: the server rejected a request as unauthenticated.
  const wasAuthenticated = useRef(isAuthenticated);
  const sessionExpired = useRef(false);
  useEffect(() => {
    if (wasAuthenticated.current && !isAuthenticated && !logout.isSuccess) {
      sessionExpired.current = true;
    }
    wasAuthenticated.current = isAuthenticated;
  }, [isAuthenticated, logout.isSuccess]);

  useEffect(() => {
    // Signing out reloads the login page, which drops the data of the
    // session from the store, and tells the user why they were signed out.
    if (logout.isSuccess) {
      const params = new URLSearchParams({ [LOGIN_NOTICE_PARAM]: logout.reason });
      window.location.assign(`${loginHref}?${params}`);
      return;
    }

    // Only try to fetch user info if token is invalid and we're not already loading/processing
    if (!isAuthenticated && fetchMeState.status === 'idle') {
      dispatch(fetchMe());
    } else if (!isAuthenticated && fetchMeState.status === 'failed') {
      const state: AuthLocationState = { from: `${location.pathname}${location.search}${location.hash}` };
      if (sessionExpired.current) state.notice = 'session-expired';
      navigate('/login', { replace: true, state });
    }
  }, [dispatch, navigate, location, loginHref, isAuthenticated, logout, fetchMeState.status]);

  return <Outlet />;
}
