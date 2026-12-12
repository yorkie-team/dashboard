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

import { forwardRef, HTMLAttributes, KeyboardEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import classNames from 'classnames';

type ShadowSize = 'xs' | 's' | 'm' | 'l';

type DropdownProps = {
  large?: boolean;
  shadow?: ShadowSize;
  className?: string;
  children: ReactNode;
} & Omit<HTMLAttributes<HTMLDivElement>, 'children'>;
type DropdownRef = HTMLDivElement;

const MENU_ITEM_SELECTOR = '[role^="menuitem"], .dropdown_title a, .dropdown_title button';

/**
 * `getMenuItems` returns the focusable menu items inside the given container,
 * in document order. Links in a dropdown title are included so arrow keys can
 * reach actions like "Create new project".
 */
export function getMenuItems(container: HTMLElement | null): Array<HTMLElement> {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR)).filter(
    (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-disabled') !== 'true',
  );
}

// isCurrentItem reports whether a menu item is the current choice: a checked
// radio item, or a link to the current page or item.
function isCurrentItem(el: HTMLElement): boolean {
  const current = el.getAttribute('aria-current');
  return el.getAttribute('aria-checked') === 'true' || (current !== null && current !== 'false');
}

// isTextField reports whether keys like Home, End and Space edit the element.
function isTextField(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
}

/**
 * `focusMenuItem` moves focus to the first, last or currently selected item
 * of the menu inside the container. `selected` falls back to the first item.
 */
export function focusMenuItem(container: HTMLElement | null, position: 'first' | 'last' | 'selected') {
  const items = getMenuItems(container);
  if (!items.length) return;
  if (position === 'last') {
    items[items.length - 1].focus();
    return;
  }
  const selected = position === 'selected' && items.find(isCurrentItem);
  (selected || items[0]).focus();
}

// Roving focus: ArrowUp/ArrowDown wrap through items, Home/End jump to the
// ends, and Space activates link items like Enter does. In a text field such
// as a filter, Home, End and Space keep editing the text, and the arrows move
// to the nearest item after or before the field.
function handleMenuKeyDown(e: KeyboardEvent<HTMLDivElement>) {
  const inTextField = isTextField(e.target);
  if (inTextField && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const items = getMenuItems(e.currentTarget);
  if (!items.length) return;
  const active = document.activeElement as HTMLElement;
  const index = items.indexOf(active);
  let next: HTMLElement | undefined;
  switch (e.key) {
    case 'ArrowDown':
      next = inTextField
        ? items.find((el) => active.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) || items[0]
        : items[(index + 1) % items.length];
      break;
    case 'ArrowUp':
      next = inTextField
        ? [...items].reverse().find((el) => active.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING) ||
          items[items.length - 1]
        : items[index <= 0 ? items.length - 1 : index - 1];
      break;
    case 'Home':
      next = items[0];
      break;
    case 'End':
      next = items[items.length - 1];
      break;
    case ' ':
      if (index >= 0 && items[index].tagName === 'A') {
        e.preventDefault();
        items[index].click();
      }
      return;
    default:
      return;
  }
  e.preventDefault();
  next.focus();
}

export const Dropdown = forwardRef<DropdownRef, DropdownProps>(
  ({ children, large, shadow, className, onKeyDown, ...restProps }, ref) => {
    const shadowClass = shadow ? `shadow_${shadow}` : '';

    return (
      <div
        ref={ref}
        className={classNames('dropdown', className, shadowClass, { dropdown_l: large })}
        {...restProps}
        onKeyDown={(e) => {
          onKeyDown && onKeyDown(e);
          if (!e.defaultPrevented) handleMenuKeyDown(e);
        }}
      >
        {children}
      </div>
    );
  },
) as any;
Dropdown.displayName = 'Dropdown';

function List({ children }: { children: ReactNode }) {
  return (
    <ul className="dropdown_list" role="menu">
      {children}
    </ul>
  );
}

function Item({
  children,
  as = 'button',
  href = '',
  border,
  selected,
  onClick,
}: {
  children: ReactNode;
  as?: 'button' | 'a' | 'link';
  href?: string;
  onClick?: React.MouseEventHandler<HTMLButtonElement | HTMLAnchorElement>;
  border?: boolean;
  // Marks the item as the current choice of a single-select menu (sort, period, role).
  selected?: boolean;
}) {
  const itemProps = selected === undefined ? { role: 'menuitem' } : { role: 'menuitemradio', 'aria-checked': selected };

  return (
    <li
      className={classNames('dropdown_item', {
        has_border: border,
      })}
      style={{ display: 'block' }}
      role="none"
    >
      {as === 'a' && (
        <a href={href} className="dropdown_menu" {...itemProps}>
          {children}
        </a>
      )}
      {as === 'link' && (
        <Link to={href} className="dropdown_menu" onClick={onClick} {...itemProps}>
          {children}
        </Link>
      )}
      {as === 'button' && (
        <button onClick={onClick} className="dropdown_menu" type="button" {...itemProps}>
          {children}
        </button>
      )}
    </li>
  );
}

function Text({ children, highlight }: { children: ReactNode; highlight?: boolean }) {
  return <span className={classNames('dropdown_text', { highlight })}>{children}</span>;
}

function Title({ children }: { children: ReactNode }) {
  return <div className="dropdown_title">{children}</div>;
}

Dropdown.List = List;
Dropdown.Item = Item;
Dropdown.Text = Text;
Dropdown.Title = Title;
