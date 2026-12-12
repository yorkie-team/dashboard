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
import { listDocuments } from 'api';
import { DATE_RANGE_OPTIONS, ProjectStats } from 'api/types';
import { ActiveDocumentChart } from './charts/ActiveDocumentChart';
import { ActiveClientChart } from './charts/ActiveClientChart';

// seriesAreEmpty reports whether nothing happened in the selected range and
// no channel is open right now.
function seriesAreEmpty(stats: ProjectStats): boolean {
  return [
    stats.activeUsersCount,
    stats.activeClientsCount,
    stats.activeDocumentsCount,
    stats.activeChannelsCount,
    stats.sessionsCount,
    stats.peakSessionsPerChannelCount,
    stats.channelsCount,
  ].every((count) => !count);
}

// hasNoActivity reports whether the project has no data at all yet, e.g. it
// was just created or no app has connected to it. Until the server first
// refreshes the cached counts they are unknown, so `hasDocuments` (from
// listing one document) stands in for them; null means it is not known yet.
function hasNoActivity(stats: ProjectStats, hasDocuments: boolean | null): boolean {
  if (!seriesAreEmpty(stats)) return false;
  if (stats.statsUpdatedAt > 0) return stats.documentsCount + stats.clientsCount === 0;
  return hasDocuments === false;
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

  // A project whose counts were never computed may be brand new or may hold
  // data the server has not counted yet. Listing one document tells them apart.
  const [documentProbe, setDocumentProbe] = useState<{ project: string; hasDocuments: boolean } | null>(null);
  const needsDocumentProbe = !!stats && stats.statsUpdatedAt === 0 && seriesAreEmpty(stats);
  const probeProject = needsDocumentProbe && project && currentProject?.name === project.name ? project.name : null;
  useEffect(() => {
    if (!probeProject) return;
    let cancelled = false;
    listDocuments('', 1, false)
      .then((documents) => {
        if (!cancelled) setDocumentProbe({ project: probeProject, hasDocuments: documents.length > 0 });
      })
      .catch(() => {
        // Without an answer the notice stays hidden rather than guessing.
      });
    return () => {
      cancelled = true;
    };
  }, [probeProject]);
  const hasDocuments = documentProbe && documentProbe.project === project?.name ? documentProbe.hasDocuments : null;

  const retry = useCallback(() => {
    dispatch(getProjectStatsAsync(range));
  }, [dispatch, range]);

  const isLoading = !stats && status !== 'failed';
  // Documents and clients are cached counts that the server refreshes in the
  // background; until the first refresh they are unknown, not zero.
  const countsReady = !!stats && stats.statsUpdatedAt > 0;
  const projectPath = project ? `/projects/${project.name}` : '';
  const showEmptyNotice = !!stats && status !== 'failed' && !!projectPath && hasNoActivity(stats, hasDocuments);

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
        {/* The notice floats over the empty charts instead of pushing them down, so
            nothing moves when it appears after the stats load. */}
        <div className={`chart_stage${showEmptyNotice ? ' is_empty' : ''}`}>
          {showEmptyNotice && (
            <div className="overview_notice is_overlay">
              <p className="overview_notice_title">Connect your first app</p>
              <p className="overview_notice_desc">
                Nothing has connected to this project yet. Quick Start walks you through attaching your first document;
                the charts fill in once it connects.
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
          <div className="chart_group">
            <ActiveUserChart stats={stats} range={range} />
            <ActiveClientChart stats={stats} range={range} />
            <ActiveDocumentChart stats={stats} range={range} />
            <ActiveChannelChart stats={stats} range={range} />
            <SessionChart stats={stats} range={range} />
            <PeakSessionChart stats={stats} range={range} />
          </div>
        </div>
      </div>
    </>
  );
}
