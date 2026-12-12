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

import { Link } from 'react-router-dom';
import { Button, Icon } from 'components';

const TABS = [
  { value: 'revisions', label: 'Revisions', path: '../history', icon: 'play' },
  { value: 'changes', label: 'Changes', path: '../changes', icon: 'lightning' },
] as const;

export type HistoryTab = (typeof TABS)[number]['value'];

/**
 * DocumentHistoryHeader is the shared header of a document's history: the
 * revisions it saved and the changes it received are two views of one past,
 * so they sit under one title and switch with one click.
 */
export function DocumentHistoryHeader({ documentKey, current }: { documentKey: string; current: HistoryTab }) {
  return (
    <div className="document_header document_history_header">
      <div className="title_box">
        <Link to=".." relative="path" className="btn_back" aria-label="Back to document">
          <Icon type="arrowBack" />
        </Link>
        <div className="title_inner">
          <strong className="title">{documentKey}</strong>
        </div>
      </div>
      <nav className="history_tabs" aria-label="Document history">
        {TABS.map((tab) => (
          <Button
            key={tab.value}
            as="link"
            href={tab.path}
            relative="path"
            color="toggle"
            size="sm"
            isActive={tab.value === current}
            aria-current={tab.value === current ? 'page' : undefined}
            icon={<Icon type={tab.icon} />}
          >
            {tab.label}
          </Button>
        ))}
      </nav>
    </div>
  );
}
