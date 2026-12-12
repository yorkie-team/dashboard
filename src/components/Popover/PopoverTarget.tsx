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

import { cloneElement, KeyboardEvent, MouseEvent } from 'react';
import { isElement } from 'utils';
import { focusMenuItem } from '../Dropdown/Dropdown';
import { usePopoverContext } from './Popover.context';

export interface PopoverTargetProps {
  children: React.ReactNode;
}

export const PopoverTarget = ({ children, ...others }: PopoverTargetProps) => {
  if (!isElement(children)) {
    throw new Error('PopoverTarget must have a single child element.');
  }

  const ctx = usePopoverContext();
  return cloneElement(children, {
    // A trigger whose popup is not a menu, such as a dialog, can say so itself.
    'aria-haspopup': children.props['aria-haspopup'] ?? 'menu',
    ...others,
    'aria-expanded': ctx.opened,
    onClick: (e: MouseEvent) => {
      // detail is 0 when the click comes from Enter or Space on the trigger.
      ctx.focusIntentRef.current = !ctx.opened && e.detail === 0 ? 'selected' : null;
      ctx.onToggle();
    },
    onKeyDown: (e: KeyboardEvent) => {
      children.props.onKeyDown && children.props.onKeyDown(e);
      if (e.defaultPrevented || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
      e.preventDefault();
      const position = e.key === 'ArrowDown' ? 'selected' : 'last';
      if (ctx.opened) {
        focusMenuItem(ctx.dropdownRef.current, position);
        return;
      }
      ctx.focusIntentRef.current = position;
      ctx.onOpen();
    },
    ref: ctx.targetRef,
  });
};

PopoverTarget.displayName = 'PopoverTarget';
