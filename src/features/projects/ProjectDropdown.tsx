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

import { useEffect, useMemo, useState } from 'react';
import { useParams, useLocation, Link } from 'react-router-dom';

import { useAppDispatch, useAppSelector } from 'app/hooks';
import { Project } from 'api/types';
import { Popover, Dropdown, Icon, Breadcrumb } from 'components';
import { selectProjectList, listProjectsAsync } from './projectsSlice';
import { selectUsers } from 'features/users/usersSlice';
import { projectPath } from './projectPath';

// Show a filter when the list no longer fits at a glance.
const FILTER_THRESHOLD = 7;

export function ProjectDropdown({ size = 'small' }: { size?: 'small' | 'large' }) {
  const { projectName } = useParams();
  const { pathname } = useLocation();
  const { projects, status, isInitialized } = useAppSelector(selectProjectList);
  const { isAuthenticated } = useAppSelector(selectUsers);
  const dispatch = useAppDispatch();
  const [opened, setOpened] = useState(false);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    // Only fetch if we haven't initialized and authenticated
    if (!isInitialized && status === 'idle' && isAuthenticated) {
      dispatch(listProjectsAsync());
    }
  }, [dispatch, isInitialized, status, isAuthenticated]);

  useEffect(() => {
    return () => {
      setOpened(false);
    };
  }, []);

  useEffect(() => {
    if (!opened) setFilter('');
  }, [opened]);

  const sortedProjects = useMemo(
    () => [...projects].sort((a: Project, b: Project) => a.name.localeCompare(b.name)),
    [projects],
  );

  if (!projectName) return null;

  const showFilter = projects.length > FILTER_THRESHOLD;
  const query = filter.trim().toLowerCase();
  const visibleProjects = query
    ? sortedProjects.filter((project: Project) => project.name.toLowerCase().includes(query))
    : sortedProjects;
  const TextComponent = size === 'small' ? Breadcrumb.Text : Dropdown.Text;

  const filterInput = showFilter && (
    <div className="dropdown_filter">
      <input
        type="search"
        className="dropdown_filter_input"
        placeholder="Filter projects"
        aria-label="Filter projects"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        autoFocus
      />
    </div>
  );

  // The rows are menu items, so arrow keys reach them like "Create new project". The link
  // of a detail page leads to the section list, so the current row is the current item,
  // not always the current page.
  const noMatch = !!query && visibleProjects.length === 0;
  const projectItems = (
    <>
      {visibleProjects.length > 0 && (
        <ul className="dropdown_list project_switcher_list" role="menu" aria-label="Projects">
          {visibleProjects.map((project: Project) => {
            const isCurrent = project.name === projectName;
            return (
              <li key={project.id} className="dropdown_item" role="none">
                <Link
                  to={projectPath(pathname, projectName, project.name)}
                  className="dropdown_menu"
                  role="menuitem"
                  aria-current={isCurrent ? 'true' : undefined}
                  onClick={() => setOpened(false)}
                >
                  <TextComponent>{project.name}</TextComponent>
                  {isCurrent && <Icon type="check" color="orange_0" />}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {/* Rendered with the filter so screen readers announce when nothing matches. */}
      {showFilter && (
        <p className={noMatch ? 'dropdown_empty' : 'blind'} role="status">
          {noMatch && <>No projects match &ldquo;{filter.trim()}&rdquo;</>}
        </p>
      )}
    </>
  );

  // TODO(hackerwins): remove breadcrumb_thumb class after refactoring.
  if (size === 'small') {
    return (
      <Popover opened={opened} onChange={setOpened}>
        <Popover.Target>
          <Breadcrumb.Item>
            <Breadcrumb.Text>{projectName}</Breadcrumb.Text>
            <Icon type="openSelector" />
          </Breadcrumb.Item>
        </Popover.Target>
        <Popover.Dropdown>
          <Dropdown shadow="s" className="project_switcher">
            {filterInput}
            {projectItems}
            <Dropdown.List>
              <Dropdown.Item as="link" href="/projects/new">
                <Icon type="plus" className="breadcrumb_thumb" />
                <Breadcrumb.Text>Create New Project</Breadcrumb.Text>
              </Dropdown.Item>
            </Dropdown.List>
          </Dropdown>
        </Popover.Dropdown>
      </Popover>
    );
  }

  return (
    <Popover opened={opened} onChange={setOpened}>
      <Popover.Target>
        <button type="button" className="btn_title">
          <strong className="title">{projectName}</strong>
          <Icon type="openSelector" className="title_icon" />
        </button>
      </Popover.Target>
      <Popover.Dropdown>
        <Dropdown shadow="s" className="project_switcher">
          <Dropdown.Title>
            <Link to="/projects/new" className="btn">
              <Icon type="plus" />
              <span className="text">Create new project</span>
            </Link>
          </Dropdown.Title>
          {filterInput}
          {projectItems}
        </Dropdown>
      </Popover.Dropdown>
    </Popover>
  );
}
