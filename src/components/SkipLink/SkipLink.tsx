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

import { MouseEvent } from 'react';

/**
 * `SkipLink` is the first focusable element of a page. It stays hidden until
 * it receives keyboard focus and then moves focus to the main content, so
 * keyboard users can bypass the header and navigation.
 */
export function SkipLink({
  targetId = 'main_content',
  children = 'Skip to main content',
}: {
  targetId?: string;
  children?: string;
}) {
  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    const target = document.getElementById(targetId);
    if (!target) return;
    // Move focus without changing the URL hash, which the router owns.
    e.preventDefault();
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus();
    target.scrollIntoView({ block: 'start' });
  };

  return (
    <a href={`#${targetId}`} className="skip_link" onClick={handleClick}>
      {children}
    </a>
  );
}
