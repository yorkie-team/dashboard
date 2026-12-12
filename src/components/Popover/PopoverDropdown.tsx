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

import { cloneElement, MouseEvent, useLayoutEffect } from 'react';
import { isElement } from 'utils';
import { focusMenuItem } from '../Dropdown/Dropdown';
import { usePopoverContext } from './Popover.context';

export interface PopoverDropdownProps {
  children: React.ReactNode;
}

export const PopoverDropdown = ({ children, ...others }: PopoverDropdownProps) => {
  if (!isElement(children)) {
    throw new Error('PopoverDropdown must have a single child element.');
  }

  const ctx = usePopoverContext();

  useLayoutEffect(() => {
    if (!ctx.opened) return;
    flipIfOverflowing(ctx.dropdownRef.current, ctx.targetRef.current);
    if (ctx.focusIntentRef.current) {
      // A field with autoFocus, such as a filter, already took focus inside the dropdown.
      const dropdown = ctx.dropdownRef.current;
      if (!dropdown?.contains(document.activeElement)) {
        focusMenuItem(dropdown, ctx.focusIntentRef.current);
      }
      ctx.focusIntentRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx.opened]);

  if (!ctx.opened) {
    return null;
  }
  return cloneElement(children, {
    ...others,
    onClick: (e: MouseEvent) => {
      children.props.onClick && children.props.onClick(e);
      if (!ctx.closeOnItemClick) return;
      const dropdown = ctx.dropdownRef.current;
      const item = (e.target as Element).closest('[role^="menuitem"]');
      if (!dropdown || !item || !dropdown.contains(item)) return;
      // Return focus to the trigger only when it was inside the menu, so a
      // dialog opened by the item can still take focus.
      const hadFocus = dropdown.contains(document.activeElement);
      ctx.onClose && ctx.onClose();
      if (hadFocus) ctx.targetRef.current?.focus();
    },
    ref: ctx.dropdownRef,
  });
};

const VIEWPORT_MARGIN = 8;

/**
 * `flipIfOverflowing` moves an absolutely or fixed positioned dropdown above
 * its trigger when it would run past the bottom of the viewport and there is
 * more room above. It keeps the same gap between trigger and dropdown.
 */
function flipIfOverflowing(dropdown: HTMLElement | null, target: HTMLElement | null) {
  if (!dropdown || !target) return;
  const style = window.getComputedStyle(dropdown);
  if (style.position !== 'absolute' && style.position !== 'fixed') return;

  const rect = dropdown.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const viewportHeight = window.innerHeight;
  if (rect.bottom <= viewportHeight - VIEWPORT_MARGIN || rect.top < targetRect.top + targetRect.height / 2) return;

  const gap = Math.max(rect.top - targetRect.bottom, 4);
  const spaceAbove = targetRect.top - VIEWPORT_MARGIN;
  const spaceBelow = viewportHeight - VIEWPORT_MARGIN - targetRect.bottom;
  if (rect.height + gap > spaceAbove && spaceAbove <= spaceBelow) return;

  const delta = targetRect.top - gap - rect.height - rect.top;
  dropdown.style.top = `${dropdown.offsetTop - parseFloat(style.marginTop || '0') + delta}px`;
  dropdown.classList.add('is_flipped');
}

PopoverDropdown.displayName = 'PopoverDropdown';
