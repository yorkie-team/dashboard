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

import { ReactNode, useEffect, useRef } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from 'app/hooks';
import { RPCStatusCode } from 'api/types';
import { getPageTitle } from 'utils/pageTitle';
import { Button, Icon } from 'components';
import { ProjectTabList, ProjectDropdown } from 'features/projects';
import {
  getProjectAsync,
  setCurrentProjectAsync,
  selectCurrentProject,
  selectProjectDetail,
} from 'features/projects/projectsSlice';
import { PageTemplate } from './PageTemplate';

/**
 * `useProjectFromURL` loads the project named in the URL once, for every project page.
 */
function useProjectFromURL(projectName: string | undefined) {
  const dispatch = useAppDispatch();
  const current = useAppSelector(selectCurrentProject);
  const detail = useAppSelector(selectProjectDetail);
  const retriedOnMount = useRef(false);

  useEffect(() => {
    if (!projectName) return;

    // A request for another project still pending (e.g. after Back during a switch) means
    // the current project is about to change, so ask for this one again below.
    if (current.project?.name === projectName && current.requestedName === projectName) {
      // Overview clears the detail when it unmounts; fill it again for the next page. A detail
      // of another project must not stay either, or the page would show and save its fields.
      if (detail.project?.id !== current.project.id && detail.status === 'idle') {
        dispatch(getProjectAsync(projectName));
      }
      return;
    }

    // Already loading or loaded this name: do not ask again on every render. After a rename,
    // the URL still has the old name until Settings navigates to the new one.
    // A failed name is asked again only once per visit, e.g. after the user accepted an invite.
    if (current.requestedName === projectName) {
      if (current.status !== 'failed' || retriedOnMount.current) return;
    }
    retriedOnMount.current = true;
    dispatch(setCurrentProjectAsync(projectName));
  }, [
    dispatch,
    projectName,
    current.project?.name,
    current.project?.id,
    current.requestedName,
    current.status,
    detail.project,
    detail.status,
  ]);

  const failed = current.status === 'failed' && current.requestedName === projectName;
  return { failed, errorCode: current.errorCode };
}

function ProjectLoadError({ projectName, errorCode }: { projectName: string; errorCode: number | null }) {
  const dispatch = useAppDispatch();
  // The server answers NOT_FOUND both for a missing project and for one the user is not a member of.
  const isMissing = errorCode === RPCStatusCode.NOT_FOUND || errorCode === RPCStatusCode.PERMISSION_DENIED;

  return (
    <div className="placeholder_box no_bg project_load_error" role="alert">
      <h3 className="desc">
        {isMissing ? "Project not found or you don't have access" : "Couldn't load this project"}
      </h3>
      <p className="sub_desc">
        {isMissing
          ? 'Check the project name in the address, or ask a project owner to invite you.'
          : 'The server did not respond as expected. Try again in a moment.'}
      </p>
      <Button.Box>
        {!isMissing && (
          <Button color="primary" onClick={() => dispatch(setCurrentProjectAsync(projectName))}>
            Try again
          </Button>
        )}
        <Button
          as="link"
          href="/projects"
          icon={<Icon type="arrowBack" />}
          color={isMissing ? 'primary' : 'default'}
          outline={!isMissing}
        >
          Back to projects
        </Button>
      </Button.Box>
    </div>
  );
}

export function ProjectPageTemplate({ className, children }: { className: string; children: ReactNode }) {
  const { pathname } = useLocation();
  const { projectName } = useParams();
  const { failed, errorCode } = useProjectFromURL(projectName);

  return (
    <PageTemplate className={className}>
      {/* The visible title is the project switcher, so the page itself needs a heading to land on. */}
      <h2 className="blind">{getPageTitle(pathname)}</h2>
      <div className="box_top">
        <div className="project_area">
          <div className="title_group">
            <ProjectDropdown size="large" />
          </div>
        </div>
      </div>
      {failed && projectName ? (
        <ProjectLoadError projectName={projectName} errorCode={errorCode} />
      ) : (
        <>
          <div className="box_tab">
            <ProjectTabList />
          </div>
          {children}
        </>
      )}
    </PageTemplate>
  );
}
