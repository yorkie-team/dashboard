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
import { useParams, Outlet, useLocation } from 'react-router-dom';
import { ProjectPageTemplate } from 'pages';
import { DocumentList } from 'features/documents';

export function DocumentsPage() {
  const documentKey = useParams().documentKey || '';
  const location = useLocation();
  // History and Changes are wide views, so they take the full width without
  // the document list.
  const isFullWidthPage = /\/(history|changes)\/?$/.test(location.pathname);

  return (
    <ProjectPageTemplate className="project_document_page">
      <div className={documentKey ? 'document_detail_area' : 'document_list_area'}>
        {documentKey && !isFullWidthPage ? (
          <div className="sidebar">
            <DocumentList isDetailOpen />
          </div>
        ) : !documentKey ? (
          <DocumentList />
        ) : null}
        <Outlet />
      </div>
    </ProjectPageTemplate>
  );
}
