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

import React from 'react';
import { useClipboard } from 'hooks';

/**
 * `CopyButton` copies `value` to the clipboard and renders its children with
 * the copy state. It also keeps a persistent, visually hidden live region so
 * the result is announced to screen readers, even when the visible toast is
 * rendered conditionally by the caller.
 */
export function CopyButton({
  children,
  timeout,
  value,
  announcement = 'Copied to clipboard',
  errorAnnouncement = 'Could not copy. Select the text and copy it manually.',
}: {
  children(payload: { copied: boolean; copy(): void; error: Error | null }): React.ReactNode;
  timeout?: number;
  value: string;
  announcement?: string;
  errorAnnouncement?: string;
}) {
  const clipboard = useClipboard({ timeout });
  const copy = () => clipboard.copy(value);
  const message = clipboard.error ? errorAnnouncement : clipboard.copied ? announcement : '';

  return (
    <>
      {children({ copy, copied: clipboard.copied, error: clipboard.error })}
      <span className="blind" role="status" aria-live="polite">
        {message}
      </span>
    </>
  );
}
