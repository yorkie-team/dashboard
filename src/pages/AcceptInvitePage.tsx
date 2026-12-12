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

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from 'app/hooks';
import { acceptInviteAsync, resetAcceptInviteStatus, selectAcceptInviteStatus } from 'features/members/membersSlice';
import { listProjectsAsync, resetProjectsInitialized } from 'features/projects/projectsSlice';
import { Button } from 'components';
import { PageTemplate } from './PageTemplate';

// formatRole turns a role of the server, such as "member", into a label.
function formatRole(role: string): string {
  return role ? role.charAt(0).toUpperCase() + role.slice(1) : 'Member';
}

export function AcceptInvitePage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const status = useAppSelector(selectAcceptInviteStatus);

  const token = useMemo(() => (searchParams.get('token') || '').trim(), [searchParams]);

  useEffect(() => {
    dispatch(resetAcceptInviteStatus());
    if (!token) return;
    dispatch(acceptInviteAsync({ token }));
  }, [dispatch, token]);

  // The accepted membership names the project only by its ID. The projects of
  // the user, which now include it, give its name to show and to link to. The
  // same list refreshes the project switchers, which may hold an older one.
  const member = status.member;
  const [project, setProject] = useState<{ status: 'loading' | 'done'; name: string | null }>({
    status: 'loading',
    name: null,
  });
  useEffect(() => {
    if (!member) return;
    let cancelled = false;
    setProject({ status: 'loading', name: null });
    // Resetting first lets the refresh run even if a list request is already in flight.
    dispatch(resetProjectsInitialized());
    dispatch(listProjectsAsync())
      .unwrap()
      .then((projects) => projects.find((p) => p.id === member.projectId)?.name ?? null)
      .catch(() => null)
      .then((name) => {
        if (!cancelled) setProject({ status: 'done', name });
      });
    return () => {
      cancelled = true;
    };
  }, [dispatch, member]);

  return (
    <PageTemplate className="invite_accept_page">
      <div className="placeholder_box">
        {!token && (
          <>
            <strong className="title">Invalid invite link</strong>
            <p className="desc">Missing token. Please check the invite link and try again.</p>
            <Button onClick={() => navigate('/projects')}>Go to Projects</Button>
          </>
        )}

        {token && status.status === 'loading' && (
          <>
            <strong className="title">Accepting invite…</strong>
            <p className="desc">Please wait a moment.</p>
          </>
        )}

        {token && status.status === 'failed' && (
          <>
            <strong className="title">Failed to accept invite</strong>
            <p className="desc">{status.error || 'Please try again or request a new invite link.'}</p>
            <Button onClick={() => dispatch(acceptInviteAsync({ token }))}>Retry</Button>
          </>
        )}

        {token && status.isSuccess && project.status === 'loading' && (
          <>
            <strong className="title">Invite accepted</strong>
            <p className="desc">Loading the project…</p>
          </>
        )}

        {token && status.isSuccess && project.status === 'done' && (
          <>
            <strong className="title" role="status">
              {project.name ? (
                <>
                  You joined <span className="project_name">{project.name}</span> as {formatRole(member?.role ?? '')}
                </>
              ) : (
                <>You joined the project as {formatRole(member?.role ?? '')}</>
              )}
            </strong>
            <p className="desc">The project is now in your project list.</p>
            <Button.Box>
              {project.name && (
                <Button as="link" href={`/projects/${encodeURIComponent(project.name)}`} color="primary">
                  Open project
                </Button>
              )}
              <Button as="link" href="/projects" color={project.name ? 'default' : 'primary'} outline={!!project.name}>
                Go to Projects
              </Button>
            </Button.Box>
          </>
        )}
      </div>
    </PageTemplate>
  );
}
