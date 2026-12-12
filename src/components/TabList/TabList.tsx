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

import { ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { NavLink as Link, useLocation } from 'react-router-dom';
import classNames from 'classnames';

function Item({ children, end, to }: { children: ReactNode; end?: boolean; to: string }) {
  return (
    <li className="tab_item">
      <Link to={to} className={({ isActive }) => classNames({ is_active: isActive }, 'tab_menu')} end={end}>
        {children}
      </Link>
    </li>
  );
}

function Text({ children }: { children: ReactNode }) {
  return <span className="tab_text">{children}</span>;
}

// Edge space kept between the active tab and the scroller edge, matching the fade width.
const EDGE_PADDING = 32;

// The tab bar scrolls horizontally on narrow screens through an ancestor
// (`.box_tab`); find it so the list can react to its scroll position.
function findScroller(list: HTMLElement | null): HTMLElement | null {
  let el = list?.parentElement ?? null;
  for (let depth = 0; el && depth < 3; depth++, el = el.parentElement) {
    const { overflowX } = window.getComputedStyle(el);
    if (overflowX === 'auto' || overflowX === 'scroll') return el;
  }
  return null;
}

export function TabList({ children }: { children: ReactNode }) {
  const listRef = useRef<HTMLUListElement>(null);
  const hasScrolledRef = useRef(false);
  const { pathname } = useLocation();
  const [overflow, setOverflow] = useState({ start: false, end: false });

  const updateOverflow = useCallback(() => {
    const scroller = findScroller(listRef.current);
    if (!scroller) {
      setOverflow((prev) => (prev.start || prev.end ? { start: false, end: false } : prev));
      return;
    }
    const maxScroll = scroller.scrollWidth - scroller.clientWidth;
    const start = scroller.scrollLeft > 1;
    const end = scroller.scrollLeft < maxScroll - 1;
    setOverflow((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
  }, []);

  // Show fade cues only on the side that has hidden tabs.
  useEffect(() => {
    const scroller = findScroller(listRef.current) ?? listRef.current?.parentElement;
    updateOverflow();
    scroller?.addEventListener('scroll', updateOverflow, { passive: true });
    window.addEventListener('resize', updateOverflow);
    return () => {
      scroller?.removeEventListener('scroll', updateOverflow);
      window.removeEventListener('resize', updateOverflow);
    };
  }, [updateOverflow]);

  // Keep the active tab visible on mount and after every route change.
  useLayoutEffect(() => {
    const scroller = findScroller(listRef.current);
    const active = listRef.current?.querySelector<HTMLElement>('.tab_menu.is_active');
    if (!scroller || !active) return;

    const scrollerRect = scroller.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    let delta = 0;
    if (activeRect.left < scrollerRect.left + EDGE_PADDING) {
      delta = activeRect.left - scrollerRect.left - EDGE_PADDING;
    } else if (activeRect.right > scrollerRect.right - EDGE_PADDING) {
      delta = activeRect.right - scrollerRect.right + EDGE_PADDING;
    }
    if (delta) {
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      scroller.scrollTo({
        left: scroller.scrollLeft + delta,
        behavior: hasScrolledRef.current && !reduceMotion ? 'smooth' : 'auto',
      });
    }
    hasScrolledRef.current = true;
    updateOverflow();
  }, [pathname, updateOverflow]);

  return (
    <ul className="tab_list" ref={listRef}>
      <li
        className={classNames('tab_fade is_start', { is_visible: overflow.start })}
        aria-hidden="true"
        role="presentation"
      />
      {children}
      <li
        className={classNames('tab_fade is_end', { is_visible: overflow.end })}
        aria-hidden="true"
        role="presentation"
      />
    </ul>
  );
}

TabList.Item = Item;
TabList.Text = Text;
