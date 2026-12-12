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

import { ReactNode, useEffect, useRef } from 'react';
import { useUncontrolled, useOutsideClick } from 'hooks';
import { PopoverContextProvider } from './Popover.context';
import { PopoverTarget } from './PopoverTarget';
import { PopoverDropdown } from './PopoverDropdown';

export function Popover({
  opened,
  defaultOpened,
  children,
  closeOnClickOutside = true,
  closeOnItemClick = true,
  onChange,
  onOpen,
  onClose,
}: {
  opened?: boolean;
  defaultOpened?: boolean;
  children: ReactNode;
  closeOnClickOutside?: boolean;
  // Close after a menu item (role="menuitem*") inside the dropdown is clicked.
  closeOnItemClick?: boolean;
  onChange?(opened: boolean): void;
  onOpen?: () => void;
  onClose?: () => void;
}) {
  const [_opened, setOpened] = useUncontrolled({
    value: opened,
    defaultValue: defaultOpened,
    finalValue: false,
    onChange,
  });

  const _onOpen = () => {
    onOpen && onOpen();
    setOpened(true);
  };

  const _onClose = () => {
    onClose && onClose();
    setOpened(false);
  };

  const _onToggle = () => {
    if (_opened) {
      onClose && onClose();
      setOpened(false);
    } else {
      onOpen && onOpen();
      setOpened(true);
    }
  };

  const targetRef = useRef<HTMLElement | null>(null);
  const dropdownRef = useRef<HTMLElement | null>(null);
  const focusIntentRef = useRef<'first' | 'last' | 'selected' | null>(null);

  useOutsideClick(
    targetRef,
    () => {
      if (closeOnClickOutside) {
        _onClose();
      }
    },
    dropdownRef,
  );

  // Escape closes the popover and returns focus to its trigger.
  useEffect(() => {
    if (!_opened) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return;
      // Mark the key as handled so an enclosing modal does not close as well.
      e.preventDefault();
      onClose && onClose();
      setOpened(false);
      targetRef.current?.focus();
    };
    // Capture phase: a popover inside a modal must see Escape before the modal does.
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [_opened]);

  return (
    <PopoverContextProvider
      value={{
        opened: _opened,
        targetRef,
        dropdownRef,
        onToggle: _onToggle,
        onOpen: _onOpen,
        onClose: _onClose,
        closeOnItemClick,
        focusIntentRef,
      }}
    >
      {children}
    </PopoverContextProvider>
  );
}

Popover.Target = PopoverTarget;
Popover.Dropdown = PopoverDropdown;
Popover.displayName = 'Popover';
