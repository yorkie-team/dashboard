/*
 * Copyright 2025 The Yorkie Authors. All rights reserved.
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

import { useState, useEffect, useRef, useCallback } from 'react';
import { formatDistanceToNow, fromUnixTime } from 'date-fns';
import { useAppSelector, useAppDispatch } from 'app/hooks';
import {
  getProjectStatsAsync,
  selectProjectDetail,
  selectProjectStats,
  selectCurrentProject,
  resetProjectDetail,
} from './projectsSlice';
import { ActiveUserChart } from './charts/ActiveUserChart';
import { ActiveChannelChart } from './charts/ActiveChannelChart';
import { SessionChart } from './charts/SessionChart';
import { PeakSessionChart } from './charts/PeakSessionChart';
import { Icon, Popover, Dropdown, Button } from 'components';
import { formatNumber } from 'utils';
import { DATE_RANGE_OPTIONS, ProjectStats } from 'api/types';
import { ActiveDocumentChart } from './charts/ActiveDocumentChart';
import { ActiveClientChart } from './charts/ActiveClientChart';

// hasNoActivity reports whether the project has no data at all yet, e.g. it
// was just created or no app has connected to it. Until the server first
// refreshes the cached counts they are unknown, so it cannot tell yet.
function hasNoActivity(stats: ProjectStats): boolean {
  const countsAreEmpty = stats.statsUpdatedAt > 0 && stats.documentsCount + stats.clientsCount === 0;
  const seriesAreEmpty = [
    stats.activeUsersCount,
    stats.activeClientsCount,
    stats.activeDocumentsCount,
    stats.activeChannelsCount,
    stats.sessionsCount,
    stats.peakSessionsPerChannelCount,
    stats.channelsCount,
  ].every((count) => !count);
  return countsAreEmpty && seriesAreEmpty;
}

export function Overview() {
  const { project } = useAppSelector(selectProjectDetail);
  const { project: currentProject } = useAppSelector(selectCurrentProject);
  const { stats, status } = useAppSelector(selectProjectStats);
  const [dateRangePickerOpened, setDateRangePickerOpened] = useState(false);
  const [range, setDateRange] = useState<keyof typeof DATE_RANGE_OPTIONS>('oneweek');
  const dispatch = useAppDispatch();
  const lastFetchedRange = useRef<string | null>(null);
  const lastFetchedProject = useRef<string | null>(null);

  useEffect(() => {
    // Wait for both project detail and current project to be set
    // currentProject ensures that the interceptor secret key is configured
    if (!project || !currentProject || project.name !== currentProject.name) return;

    const currentKey = `${project.name}-${range}`;
    const lastKey = `${lastFetchedProject.current}-${lastFetchedRange.current}`;

    // Only fetch if we haven't fetched this combination before and not currently loading
    if (currentKey !== lastKey && status !== 'loading') {
      lastFetchedProject.current = project.name;
      lastFetchedRange.current = range;
      dispatch(getProjectStatsAsync(range));
    }
  }, [project, currentProject, range, dispatch, status]);

  useEffect(() => {
    return () => {
      dispatch(resetProjectDetail());
    };
  }, [dispatch]);

  const retry = useCallback(() => {
    dispatch(getProjectStatsAsync(range));
  }, [dispatch, range]);

  const isLoading = !stats && status !== 'failed';
  // Documents and clients are cached counts that the server refreshes in the
  // background; until the first refresh they are unknown, not zero.
  const countsReady = !!stats && stats.statsUpdatedAt > 0;
  const projectPath = project ? `/projects/${project.name}` : '';

  return (
    <>
      <div className="usage" aria-busy={isLoading || undefined}>
        <ul className={`usage_list${isLoading ? ' is_loading' : ''}`}>
          <li className="usage_item link_type">
            <span className="title">Documents</span>
            <span className="info_text">{formatNumber(countsReady ? stats?.documentsCount : undefined)}</span>
            <span className="usage_desc">Stored in this project</span>
          </li>
          <li className="usage_item link_type">
            <span className="title">Clients</span>
            <span className="info_text">{formatNumber(countsReady ? stats?.clientsCount : undefined)}</span>
            <span className="usage_desc">Activated clients</span>
          </li>
          <li className="usage_item link_type">
            <span className="title">Channels</span>
            <span className="info_text">{formatNumber(stats?.channelsCount)}</span>
            <span className="usage_desc">Open right now</span>
          </li>
        </ul>
        <p className="usage_status" role="status">
          {stats &&
            (countsReady
              ? `Document and client counts updated ${formatDistanceToNow(fromUnixTime(stats.statsUpdatedAt), {
                  addSuffix: true,
                })}.`
              : "Document and client counts are not available yet. They appear after the server refreshes this project's stats.")}
        </p>
      </div>
      {status === 'failed' && (
        <div className="overview_notice" role="alert">
          <p className="overview_notice_title">Couldn&rsquo;t load project stats.</p>
          <p className="overview_notice_desc">
            {stats
              ? `The numbers below are from the last successful load, not ${DATE_RANGE_OPTIONS[range].toLowerCase()}. Check your connection, then try again.`
              : 'Check your connection, then try again.'}
          </p>
          <Button outline size="sm" onClick={retry}>
            Retry
          </Button>
        </div>
      )}
      {stats && status !== 'failed' && hasNoActivity(stats) && projectPath && (
        <div className="overview_notice">
          <p className="overview_notice_title">No activity yet</p>
          <p className="overview_notice_desc">
            Charts fill in once an app connects to this project. Follow Quick Start to attach your first document, or
            copy your project&rsquo;s keys from API Keys.
          </p>
          <div className="overview_notice_actions">
            <Button as="link" href={`${projectPath}/quickstart`} size="sm" color="primary">
              Open Quick Start
            </Button>
            <Button as="link" href={`${projectPath}/apikeys`} size="sm" outline>
              View API Keys
            </Button>
          </div>
        </div>
      )}
      <div className="chart_area">
        <div className="filter">
          <div className="filter_list">
            <div className="filter_item">
              <Popover opened={dateRangePickerOpened} onChange={setDateRangePickerOpened}>
                <Popover.Target>
                  <button type="button" className="btn btn_small filter_desc">
                    <span className="text">{DATE_RANGE_OPTIONS[range]}</span>
                    <Icon type="arrow" className="icon_arrow" />
                  </button>
                </Popover.Target>
                <Popover.Dropdown>
                  <Dropdown>
                    <Dropdown.List>
                      {Object.entries(DATE_RANGE_OPTIONS).map(([dateRange, label]) => (
                        <Dropdown.Item
                          key={dateRange}
                          selected={range === dateRange}
                          onClick={() => {
                            setDateRange(dateRange as keyof typeof DATE_RANGE_OPTIONS);
                            setDateRangePickerOpened(false);
                          }}
                        >
                          {range === dateRange && <Icon type="check" color="orange_0" />}
                          <Dropdown.Text>{label}</Dropdown.Text>
                        </Dropdown.Item>
                      ))}
                    </Dropdown.List>
                  </Dropdown>
                </Popover.Dropdown>
              </Popover>
            </div>
          </div>
        </div>
        <div className="chart_group">
          <ActiveUserChart stats={stats} range={range} />
          <ActiveClientChart stats={stats} range={range} />
          <ActiveDocumentChart stats={stats} range={range} />
          <ActiveChannelChart stats={stats} range={range} />
          <SessionChart stats={stats} range={range} />
          <PeakSessionChart stats={stats} range={range} />
        </div>
      </div>
    </>
  );
}
