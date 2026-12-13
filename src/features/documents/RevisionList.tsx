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

import {
  ChangeEvent,
  KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import classNames from 'classnames';
import { RevisionSummary } from 'api';
import { Button, Icon } from 'components';
import {
  formatRevisionTime,
  groupByDay,
  keyTargetIndex,
  olderThan,
  revealScrollTop,
  revisionName,
  revisionOptionText,
  rowStates,
  stepIndex,
  StepDirection,
} from './revisionListModel';

export type RevisionListProps = {
  revisions: Array<RevisionSummary>; // newest first, as loaded
  selectedId: string | null;
  baseId: string | null; // effective base of the comparison; null when not comparing or none
  showBase: boolean; // true in the Diff / Side by side views: base radios appear
  getNumber: (id: string) => number | null; // null when the total is unknown
  onSelect: (id: string) => void;
  onBaseChange: (id: string) => void;
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadOlder: () => void;
  countLabel: string; // e.g. "130" or "100 loaded"
  use24HourClock: boolean;
};

const BASE_HINT = 'Pick the circle beside an older revision to compare from it.';

// REVEAL_MARGIN keeps a revealed row away from the edges of the list.
const REVEAL_MARGIN = 8;

// RevisionList is the desktop rail: the loaded revisions grouped by day,
// newest on top. Selection follows focus; in compare views a radio beside
// each older revision picks the base.
export function RevisionList({
  revisions,
  selectedId,
  baseId,
  showBase,
  getNumber,
  onSelect,
  onBaseChange,
  hasMore,
  isLoadingMore,
  onLoadOlder,
  countLabel,
  use24HourClock,
}: RevisionListProps) {
  const groups = useMemo(() => groupByDay(revisions, new Date()), [revisions]);
  const states = rowStates(revisions, selectedId, baseId, showBase);
  const [rovingId, setRovingId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef(new Map<string, HTMLButtonElement>());
  const id = useId();
  const headingId = `${id}-heading`;
  const hintId = `${id}-hint`;
  const radioName = `${id}-base`;

  const has = (rid: string | null) => rid !== null && revisions.some((r) => r.id === rid);
  const tabStopId = has(rovingId) ? rovingId : has(selectedId) ? selectedId : revisions[0]?.id;

  useEffect(() => {
    setRovingId(selectedId);
  }, [selectedId]);

  // Scrolls the list itself, never the page: scrollIntoView would also move
  // the window when the rail is sticky.
  const reveal = useCallback((el: HTMLElement | undefined) => {
    const container = scrollRef.current;
    if (!container || !el) return;
    const containerRect = container.getBoundingClientRect();
    const rect = el.getBoundingClientRect();
    const itemTop = rect.top - containerRect.top + container.scrollTop;
    container.scrollTop = revealScrollTop(
      container.scrollTop,
      container.clientHeight,
      itemTop,
      rect.height,
      REVEAL_MARGIN,
    );
  }, []);

  // Keep the selected revision in view, also when it changes from outside the
  // list (step buttons, URL) and after older pages load below.
  useLayoutEffect(() => {
    if (selectedId !== null) reveal(rowRefs.current.get(selectedId));
  }, [selectedId, revisions.length, reveal]);

  if (revisions.length === 0) return null;

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = keyTargetIndex(e.key, index, revisions.length);
    if (next === null) return;
    e.preventDefault();
    const target = revisions[next];
    const el = rowRefs.current.get(target.id);
    setRovingId(target.id);
    if (el) {
      el.focus({ preventScroll: true });
      reveal(el);
    }
    if (target.id !== selectedId) onSelect(target.id);
  };

  return (
    <aside className={classNames('revision_list', { is_compare: showBase })} aria-labelledby={headingId}>
      <div className="revision_list_head">
        <h2 className="revision_list_title" id={headingId}>
          Revisions
        </h2>
        <span className="revision_list_count">{countLabel}</span>
      </div>
      {showBase && (
        <p className="revision_list_hint" id={hintId}>
          {BASE_HINT}
        </p>
      )}

      <div className="revision_list_scroll" ref={scrollRef}>
        {groups.map((group) => (
          <div className="revision_list_day" key={group.key}>
            <h3 className="revision_list_day_title">{group.heading}</h3>
            <ul className="revision_list_items">
              {group.rows.map(({ revision: r, index }) => {
                const state = states[index];
                const number = getNumber(r.id);
                const time = formatRevisionTime(r.createdAt, use24HourClock);
                return (
                  <li
                    key={r.id}
                    className={classNames('revision_list_item', {
                      is_selected: state.selected,
                      is_base: state.base,
                      is_in_range: state.inRange,
                    })}
                  >
                    {showBase && (
                      <span className="revision_list_base">
                        {state.baseEligible && (
                          <label className="revision_list_radio">
                            <input
                              type="radio"
                              name={radioName}
                              value={r.id}
                              checked={state.base}
                              onChange={() => onBaseChange(r.id)}
                              aria-label={`Compare from ${revisionName(r, number, use24HourClock)}`}
                              aria-describedby={hintId}
                            />
                          </label>
                        )}
                      </span>
                    )}
                    <button
                      type="button"
                      ref={(el) => {
                        if (el) rowRefs.current.set(r.id, el);
                        else rowRefs.current.delete(r.id);
                      }}
                      className="revision_list_row"
                      tabIndex={r.id === tabStopId ? 0 : -1}
                      aria-current={state.selected ? 'true' : undefined}
                      onClick={() => {
                        setRovingId(r.id);
                        onSelect(r.id);
                      }}
                      onFocus={() => setRovingId(r.id)}
                      onKeyDown={(e) => handleKeyDown(e, index)}
                    >
                      <span className="revision_list_primary">{r.label || time}</span>
                      <span className="revision_list_meta">
                        {r.label && <span>{time}</span>}
                        {number !== null ? <span>#{number}</span> : r.serverSeq > 0 && <span>seq {r.serverSeq}</span>}
                        {state.base && <span className="revision_list_tag">Base</span>}
                      </span>
                      {r.description && (
                        <span className="revision_list_desc" title={r.description}>
                          {r.description}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        {hasMore && (
          <div className="revision_list_more">
            <button type="button" className="revision_list_load" onClick={onLoadOlder} disabled={isLoadingMore}>
              {isLoadingMore ? 'Loading…' : 'Load older revisions'}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}

const LOAD_OLDER_VALUE = '__load_older__';

// RevisionPicker is the tablet and phone form of the list: step buttons and
// native selects for the revision and, in compare views, the base.
export function RevisionPicker({
  revisions,
  selectedId,
  baseId,
  showBase,
  getNumber,
  onSelect,
  onBaseChange,
  hasMore,
  isLoadingMore,
  onLoadOlder,
  use24HourClock,
}: RevisionListProps) {
  if (revisions.length === 0) return null;

  const selectedIndex = selectedId === null ? -1 : revisions.findIndex((r) => r.id === selectedId);
  const older = olderThan(revisions, selectedId);
  const optionText = (r: RevisionSummary) => revisionOptionText(r, getNumber(r.id), use24HourClock);
  const loadOption = hasMore && (
    <option value={LOAD_OLDER_VALUE} disabled={isLoadingMore}>
      {isLoadingMore ? 'Loading…' : 'Load older revisions…'}
    </option>
  );

  // Stepping past the oldest loaded revision loads the next page.
  const canStep = (direction: StepDirection) => stepIndex(selectedIndex, revisions.length, direction) !== null;
  const step = (direction: StepDirection) => {
    const next = stepIndex(selectedIndex, revisions.length, direction);
    if (next !== null) onSelect(revisions[next].id);
    else if (direction === 'older' && hasMore && !isLoadingMore) onLoadOlder();
  };

  const handleChange = (onChange: (value: string) => void) => (e: ChangeEvent<HTMLSelectElement>) => {
    if (e.target.value === LOAD_OLDER_VALUE) {
      onLoadOlder();
      return;
    }
    if (e.target.value) onChange(e.target.value);
  };

  return (
    <div className="revision_picker">
      <div className="revision_picker_row">
        <Button
          className="revision_picker_step"
          icon={<Icon type="arrowBack" />}
          color="toggle"
          outline
          disabled={!canStep('older') && (!hasMore || isLoadingMore)}
          onClick={() => step('older')}
          aria-label="Older revision"
        />
        <label className="revision_picker_field">
          <span className="revision_picker_label">Revision</span>
          <select
            className="revision_picker_select"
            value={selectedIndex >= 0 ? selectedId! : ''}
            onChange={handleChange(onSelect)}
          >
            {selectedIndex < 0 && (
              <option value="" disabled>
                Select a revision
              </option>
            )}
            {revisions.map((r) => (
              <option key={r.id} value={r.id}>
                {optionText(r)}
              </option>
            ))}
            {loadOption}
          </select>
        </label>
        <Button
          className="revision_picker_step is_newer"
          icon={<Icon type="arrowBack" />}
          color="toggle"
          outline
          disabled={!canStep('newer')}
          onClick={() => step('newer')}
          aria-label="Newer revision"
        />
      </div>
      {showBase && (
        <div className="revision_picker_row is_base">
          <label className="revision_picker_field">
            <span className="revision_picker_label">Compare from</span>
            <select
              className="revision_picker_select"
              value={baseId !== null && older.some((r) => r.id === baseId) ? baseId : ''}
              onChange={handleChange(onBaseChange)}
            >
              {(baseId === null || !older.some((r) => r.id === baseId)) && (
                <option value="" disabled>
                  {older.length > 0 ? 'Select an older revision' : 'No older revision loaded'}
                </option>
              )}
              {older.map((r) => (
                <option key={r.id} value={r.id}>
                  {optionText(r)}
                </option>
              ))}
              {loadOption}
            </select>
          </label>
        </div>
      )}
    </div>
  );
}
