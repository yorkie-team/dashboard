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

import { useEffect, useState, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { fromUnixTime, format } from 'date-fns';
import classNames from 'classnames';

import { useAppDispatch, useAppSelector } from 'app/hooks';
import { selectProjectList, listProjectsAsync, resetProjectsInitialized } from './projectsSlice';
import { selectUsers } from 'features/users/usersSlice';
import { Project } from 'api/types';
import { Button, Icon, Popover, Dropdown, SearchBar } from 'components';

// TODO(chacha912): Extract to Cards component
function ProjectCards({
  projects,
  totalProjectsCount,
  viewType,
  query,
  onClearQuery,
}: {
  projects: Array<Project>;
  totalProjectsCount: number;
  viewType: 'list' | 'card';
  query: string;
  onClearQuery: () => void;
}) {
  if (totalProjectsCount === 0) {
    return (
      <Link to={'/projects/new'} className="placeholder_box">
        <p className="desc">
          Get started by
          <br />
          <span className="blue_dark">creating a new project</span>
        </p>
      </Link>
    );
  }
  if (projects.length === 0) {
    return (
      <div className="placeholder_box">
        <p className="desc">No projects match &lsquo;{query}&rsquo;</p>
        <Button outline onClick={onClearQuery}>
          Clear search
        </Button>
      </div>
    );
  }

  // TODO(hackerwins): implement information(Connections, Storage, Load) of project
  return (
    <>
      <div className={classNames('project_table', { is_active: viewType === 'list' })}>
        <div className="thead">
          <span className="th title">Project title</span>
          <span className="th">Created At</span>
        </div>
        <ul className="tbody_list">
          {projects.map(({ name, createdAt }: Project) => (
            <li key={name} className="tbody_item">
              <Link to={`./${name}`} className="link">
                <span className="td title">{name}</span>
                <span className="td"> {format(fromUnixTime(createdAt), 'yyyy-MM-dd')} </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <div className={classNames('card', { is_active: viewType === 'card' })}>
        <ul className="card_list">
          {projects.map(({ name, createdAt }: Project) => (
            <li key={name} className="card_item shadow_xs">
              <Link to={`./${name}`} className="link">
                <div className="title">
                  <strong className="title_text">{name}</strong>
                </div>
                <dl className="info_list">
                  <dt className="info_title">Created At</dt>
                  <dd className="info_desc">{format(fromUnixTime(createdAt), 'yyyy-MM-dd')}</dd>
                </dl>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

function ProjectCardsSkeleton() {
  return (
    <div className="card is_active project_skeleton" aria-busy="true">
      <p className="blind">Loading projects</p>
      <ul className="card_list" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <li key={i} className="card_item">
            <div className="link">
              <span className="skeleton_bar" />
              <span className="skeleton_bar is_small" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

const SORT_OPTION = {
  alphabet: 'Alphabetical',
  createdAt: 'Date created',
};
type SortKey = keyof typeof SORT_OPTION;
type ViewType = 'list' | 'card';

const VIEW_STORAGE_KEY = 'projects.viewType';
const SORT_STORAGE_KEY = 'projects.sort';

// readPreference reads a stored list preference. Storage can be unavailable
// (private mode, blocked site data), so it falls back to the default.
function readPreference<T extends string>(key: string, allowed: ReadonlyArray<T>, fallback: T): T {
  try {
    const value = window.localStorage.getItem(key);
    return value && (allowed as ReadonlyArray<string>).includes(value) ? (value as T) : fallback;
  } catch {
    return fallback;
  }
}

function writePreference(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore: the preference just does not persist.
  }
}

function sortProjects(projects: Array<Project>, sortKey: SortKey): Array<Project> {
  if (sortKey === 'alphabet') {
    return [...projects].sort((p1, p2) => (p1.name > p2.name ? 1 : -1));
  }
  return [...projects].sort((p1, p2) => p2.createdAt - p1.createdAt);
}
// ProjectList represents the list of projects in the application.
export function ProjectList() {
  const dispatch = useAppDispatch();
  const { projects: allProjects, status, isInitialized } = useAppSelector(selectProjectList);
  const { isAuthenticated } = useAppSelector(selectUsers);
  const [query, setQuery] = useState('');
  const [viewType, setViewTypeState] = useState<ViewType>(() =>
    readPreference<ViewType>(VIEW_STORAGE_KEY, ['list', 'card'], 'card'),
  );
  const [sortOpened, setSortOpened] = useState(false);
  const [sortKey, setSortKeyState] = useState<SortKey>(() =>
    readPreference<SortKey>(SORT_STORAGE_KEY, ['alphabet', 'createdAt'], 'createdAt'),
  );

  const setViewType = useCallback((value: ViewType) => {
    setViewTypeState(value);
    writePreference(VIEW_STORAGE_KEY, value);
  }, []);

  const setSortKey = useCallback((value: SortKey) => {
    setSortKeyState(value);
    writePreference(SORT_STORAGE_KEY, value);
    setSortOpened(false);
  }, []);

  const trimmedQuery = query.trim();
  const projects = useMemo(() => {
    const needle = trimmedQuery.toLowerCase();
    const matched = needle ? allProjects.filter((project) => project.name.toLowerCase().includes(needle)) : allProjects;
    return sortProjects(matched, sortKey);
  }, [allProjects, trimmedQuery, sortKey]);

  const handleChangeQuery = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setQuery(e.target.value);
  }, []);

  // The list filters as people type, so submitting only keeps the page from
  // reloading.
  const handleSearch = useCallback((e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
  }, []);

  const clearQuery = useCallback(() => setQuery(''), []);

  const retry = useCallback(() => {
    dispatch(listProjectsAsync());
  }, [dispatch]);

  useEffect(() => {
    // Only fetch projects if not already initialized and authenticated
    if (!isInitialized && status === 'idle' && isAuthenticated) {
      dispatch(listProjectsAsync());
    }
  }, [dispatch, isInitialized, status, isAuthenticated]);

  useEffect(() => {
    return () => {
      setSortOpened(false);
    };
  }, []);

  return (
    <>
      <div className="project_area">
        <div className="title_group">
          <h2 className="title">Projects</h2>
          <Button.Box>
            <Button
              color="toggle"
              isActive={viewType === 'card'}
              blindText
              icon={<Icon type="viewGrid" />}
              onClick={() => {
                setViewType('card');
              }}
            >
              grid layout
            </Button>
            <Button
              color="toggle"
              isActive={viewType === 'list'}
              blindText
              icon={<Icon type="viewList" />}
              onClick={() => {
                setViewType('list');
              }}
            >
              list layout
            </Button>
            <Button as="link" href="/projects/new" className="btn_plus" icon={<Icon type="plus" />}>
              New Project
            </Button>
          </Button.Box>
        </div>
        <div className="search_area">
          <SearchBar
            placeholder="Search projects"
            autoComplete="off"
            onChange={handleChangeQuery}
            value={query}
            onSubmit={handleSearch}
          />
          <p className="blind" role="status" aria-live="polite">
            {trimmedQuery && status === 'idle'
              ? `${projects.length} ${projects.length === 1 ? 'project' : 'projects'} found`
              : ''}
          </p>
          <div className="filter">
            <ul className="filter_list">
              <li className="filter_item">
                <Popover opened={sortOpened} onChange={setSortOpened}>
                  <Popover.Target>
                    <button type="button" className="btn btn_small filter_desc">
                      <span className="filter_title">Sort:</span>
                      <span className="text">{SORT_OPTION[sortKey]}</span>
                      <Icon type="arrow" className="icon_arrow" />
                    </button>
                  </Popover.Target>
                  <Popover.Dropdown>
                    <Dropdown>
                      <Dropdown.List>
                        <Dropdown.Item selected={sortKey === 'alphabet'} onClick={() => setSortKey('alphabet')}>
                          {sortKey === 'alphabet' && <Icon type="check" color="orange_0" />}
                          <Dropdown.Text>{SORT_OPTION.alphabet}</Dropdown.Text>
                        </Dropdown.Item>
                        <Dropdown.Item selected={sortKey === 'createdAt'} onClick={() => setSortKey('createdAt')}>
                          {sortKey === 'createdAt' && <Icon type="check" color="orange_0" />}
                          <Dropdown.Text>{SORT_OPTION.createdAt}</Dropdown.Text>
                        </Dropdown.Item>
                      </Dropdown.List>
                    </Dropdown>
                  </Popover.Dropdown>
                </Popover>
              </li>
            </ul>
          </div>
        </div>
      </div>
      {status === 'loading' && <ProjectCardsSkeleton />}
      {status === 'failed' && (
        <div className="placeholder_box" role="alert">
          <p className="desc">Couldn&rsquo;t load your projects.</p>
          <p className="sub_desc">Check your connection, then try again.</p>
          <Button outline onClick={retry}>
            Retry
          </Button>
        </div>
      )}
      {status === 'idle' && (
        <ProjectCards
          projects={projects}
          totalProjectsCount={allProjects.length}
          viewType={viewType}
          query={trimmedQuery}
          onClearQuery={clearQuery}
        />
      )}
    </>
  );
}
