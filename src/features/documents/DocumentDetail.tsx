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

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fromUnixTime, format } from 'date-fns';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from 'app/hooks';
import { selectPreferences } from 'features/users/usersSlice';
import {
  selectDocumentDetail,
  getDocumentAsync,
  removeDocumentByAdminAsync,
  compactDocumentAsync,
} from './documentsSlice';
import { selectCurrentProject } from 'features/projects/projectsSlice';
import { Icon, Button, CodeBlock, CopyButton, Popover, Dropdown, Modal } from 'components';
import { formatNumber, humanFileSize } from 'utils/format';
import { RPCStatusCode } from 'api/types';
import { getErrorCode, getErrorMessage, isDocumentAttached } from './handledError';

// schemaPath returns the schema page of a `name@version` schema key.
function schemaPath(projectName: string, schemaKey: string): string {
  const at = schemaKey.lastIndexOf('@');
  const name = at > 0 ? schemaKey.slice(0, at) : schemaKey;
  return `/projects/${encodeURIComponent(projectName)}/schemas/${encodeURIComponent(name)}`;
}

export function DocumentDetail() {
  const navigate = useNavigate();
  const { document: loadedDocument, status } = useAppSelector(selectDocumentDetail);
  const { project: currentProject } = useAppSelector(selectCurrentProject);
  const { use24HourClock } = useAppSelector(selectPreferences);
  const dispatch = useAppDispatch();
  const params = useParams();
  const documentKey = params.documentKey || '';
  // The store keeps the previous document until the next one arrives, so show only the one this route asks for.
  const document = loadedDocument?.key === documentKey ? loadedDocument : null;
  // NOTE(chacha912): Re-formatting a large root on every render is costly, so
  // only redo it when the document itself changes.
  const documentJSONStr = useMemo(
    () => JSON.stringify(document ? JSON.parse(document.root) : {}, null, '\t'),
    [document],
  );
  const presencesJSONStr = useMemo(() => JSON.stringify(document?.presences, null, '\t') || '{}', [document]);
  const [showContent, setShowContent] = useState<'root' | 'presence'>('root');
  const [opened, setOpened] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isCompactModalOpen, setIsCompactModalOpen] = useState(false);
  const [compactSuccess, setCompactSuccess] = useState(false);
  const [loadError, setLoadError] = useState<{ code: RPCStatusCode | null; message: string } | null>(null);
  const [fetchedAt, setFetchedAt] = useState<Date | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (compactSuccess) {
      const timer = setTimeout(() => setCompactSuccess(false), 2000);
      return () => clearTimeout(timer);
    }
  }, [compactSuccess]);

  // latestRequestId keeps a slow answer for the previous document off this one.
  const latestRequestId = useRef<string | null>(null);
  const fetchDocument = useCallback(async () => {
    setLoadError(null);
    const request = dispatch(getDocumentAsync({ documentKey }));
    latestRequestId.current = request.requestId;
    const result = await request;
    if (latestRequestId.current !== request.requestId) return;
    if (getDocumentAsync.rejected.match(result)) {
      setLoadError({ code: getErrorCode(result.payload), message: getErrorMessage(result.payload) });
      return;
    }
    setFetchedAt(new Date());
  }, [dispatch, documentKey]);

  const projectName = currentProject?.name;
  useEffect(() => {
    if (!projectName || !documentKey) return;

    fetchDocument();
  }, [fetchDocument, projectName, documentKey]);

  // The loading, error and loaded states share the header so it keeps its place when the document arrives.
  // The header is keyed so React keeps its node instead of reusing the loading placeholder in its slot.
  const titleBox = (
    <div className="title_box">
      <Link to="../" className="btn_back" aria-label="Back to documents">
        <Icon type="arrowBack" />
      </Link>
      <div className="title_inner">
        <strong className="title">{documentKey}</strong>
        {/* While loading, an invisible date of today keeps the key from reflowing when the real one arrives. */}
        <span className="date" aria-hidden={!document} style={document ? undefined : { visibility: 'hidden' }}>
          {format(
            document ? fromUnixTime(document.updatedAt) : new Date(),
            `MMM d${!document || new Date().getFullYear() === fromUnixTime(document.updatedAt).getFullYear() ? '' : ', yyyy'}, ${use24HourClock ? 'HH:mm' : 'h:mm a'}`,
          )}
        </span>
      </div>

      <div className="btn_refresh_box">
        <span className="date" aria-live="polite">
          {status === 'loading'
            ? fetchedAt
              ? 'Refreshing…'
              : 'Loading…'
            : fetchedAt && `As of ${format(fetchedAt, use24HourClock ? 'HH:mm:ss' : 'h:mm:ss a')}`}
        </span>
        <Button outline size="sm" icon={<Icon type="repeat" />} onClick={fetchDocument} disabled={status === 'loading'}>
          Refresh
        </Button>
      </div>

      {document && (
        <Popover opened={opened} onChange={setOpened}>
          <Popover.Target>
            <button type="button" className="btn btn_more" aria-label="More actions">
              <Icon type="moreLarge" />
            </button>
          </Popover.Target>
          <Popover.Dropdown>
            <Dropdown>
              <Dropdown.Title>More Options</Dropdown.Title>
              <Dropdown.List>
                <Dropdown.Item
                  onClick={async () => {
                    setOpened(false);
                    if (document && document.attachedClients > 0) {
                      setIsCompactModalOpen(true);
                    } else {
                      const result = await dispatch(compactDocumentAsync({ documentKey, force: false }));
                      if (compactDocumentAsync.fulfilled.match(result) && result.payload === false) {
                        setIsCompactModalOpen(true);
                      } else if (compactDocumentAsync.fulfilled.match(result)) {
                        setCompactSuccess(true);
                        await dispatch(getDocumentAsync({ documentKey }));
                      }
                    }
                  }}
                >
                  <Dropdown.Text>Compact Document</Dropdown.Text>
                </Dropdown.Item>
                <Dropdown.Item
                  onClick={() => {
                    setDeleteError(null);
                    setIsModalOpen(true);
                  }}
                >
                  <Dropdown.Text highlight>Delete Document</Dropdown.Text>
                </Dropdown.Item>
              </Dropdown.List>
            </Dropdown>
          </Popover.Dropdown>
        </Popover>
      )}
    </div>
  );

  const infoList = (
    <dl className="info_list">
      <div className="info_item">
        <dt className="info_title">Clients</dt>
        <dd className="info_desc">{document ? formatNumber(document.attachedClients) : '\u00a0'}</dd>
      </div>
      <div className="info_item right_align">
        <dt className="info_title">Size</dt>
        <dd className="info_desc">
          {document ? (
            <>
              live: {humanFileSize((document.docSize?.live?.data ?? 0) + (document.docSize?.live?.meta ?? 0))}, gc:{' '}
              {humanFileSize((document.docSize?.gc?.data ?? 0) + (document.docSize?.gc?.meta ?? 0))}
            </>
          ) : (
            '\u00a0'
          )}
        </dd>
      </div>
    </dl>
  );

  if (!document || loadError) {
    return (
      <div className="detail_content">
        <div className="document_header" key="header">
          {titleBox}
          {!loadError && infoList}
        </div>
        {loadError ? (
          <div className="placeholder_box no_bg" role="alert">
            <p className="desc">
              {loadError.code === RPCStatusCode.NOT_FOUND
                ? `No document with key "${documentKey}" in this project.`
                : `Could not load this document: ${loadError.message}`}
            </p>
            <Button.Box>
              <Button outline size="sm" icon={<Icon type="repeat" />} onClick={fetchDocument}>
                Retry
              </Button>
              <Button as="link" href="../" outline size="sm">
                Back to documents
              </Button>
            </Button.Box>
          </div>
        ) : (
          <div className="placeholder_box no_bg" role="status">
            <p className="desc">{status === 'loading' ? 'Loading document…' : ''}</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="detail_content" style={{ position: 'relative' }}>
        {compactSuccess && (
          <div
            className="shadow_l"
            role="status"
            aria-live="polite"
            aria-atomic="true"
            style={{
              position: 'fixed',
              top: 80,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 1000,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: 8,
              borderRadius: 8,
              background: 'var(--gray-800)',
              color: 'var(--gray-000)',
              fontSize: 12,
              fontWeight: 500,
              width: 'max-content',
            }}
          >
            <Icon type="check" />
            Document compacted
          </div>
        )}
        <div className="document_header" key="header">
          {titleBox}
          {infoList}
        </div>
        <div className="codeblock_header">
          <div className="box_left">
            <Link to="history" className="badge" style={{ cursor: 'pointer', textDecoration: 'none' }}>
              <Icon type="play" />
              History
            </Link>
            <Link to="changes" className="badge" style={{ cursor: 'pointer', textDecoration: 'none' }}>
              <Icon type="lightning" />
              Changes
            </Link>
            {document.schemaKey && currentProject && (
              <Link
                to={schemaPath(currentProject.name, document.schemaKey)}
                className="badge"
                style={{ textDecoration: 'none' }}
                aria-label={`Schema ${document.schemaKey}`}
              >
                <Icon type="viewList" />
                {document.schemaKey}
              </Link>
            )}
          </div>
          <div className="box_right">
            <Button
              icon={<Icon type="branch" />}
              color="toggle"
              size="sm"
              onClick={() => setShowContent('root')}
              isActive={showContent === 'root'}
            >
              Root
            </Button>
            <Button
              icon={<Icon type="addMember" />}
              color="toggle"
              size="sm"
              onClick={() => setShowContent('presence')}
              isActive={showContent === 'presence'}
            >
              Presences
            </Button>
            <div className="btn_area">
              <CopyButton value={showContent === 'root' ? documentJSONStr : presencesJSONStr} timeout={1000}>
                {({ copied, copy }) => (
                  <>
                    <Button
                      icon={<Icon type="copy" />}
                      color="toggle"
                      outline
                      onClick={copy}
                      aria-label={showContent === 'root' ? 'Copy root JSON' : 'Copy presences JSON'}
                    />
                    {copied && (
                      <div className="toast_box shadow_l">
                        <Icon type="check" />
                        Copied
                      </div>
                    )}
                  </>
                )}
              </CopyButton>
            </div>
          </div>
        </div>
        {showContent === 'root' && (
          <div className="codeblock">
            <CodeBlock.Code code={documentJSONStr} language="json" withLineNumbers />
          </div>
        )}
        {showContent === 'presence' && (
          <div className="codeblock">
            <CodeBlock.Code code={presencesJSONStr} language="json" withLineNumbers />
          </div>
        )}
      </div>
      {isModalOpen && (
        <Modal onClose={() => setIsModalOpen(false)}>
          <Modal.Top>
            <Icon type="alert" className="red_0" />
          </Modal.Top>
          <Modal.Content>
            <Modal.Title>Delete document "{documentKey}"?</Modal.Title>
            <Modal.Description>
              {document.attachedClients > 0
                ? `${formatNumber(document.attachedClients)} client(s) are attached to this document.`
                : 'No clients are attached to this document.'}
            </Modal.Description>
            {deleteError && (
              <p className="document_modal_error" role="alert">
                {deleteError}
              </p>
            )}
          </Modal.Content>
          <Modal.Bottom>
            <Button.Box fullWidth>
              <Button
                outline
                onClick={() => {
                  setIsModalOpen(false);
                }}
              >
                No, cancel
              </Button>
              <Button
                color="danger"
                disabled={isDeleting}
                onClick={async () => {
                  setIsDeleting(true);
                  setDeleteError(null);
                  const result = await dispatch(removeDocumentByAdminAsync({ documentKey: documentKey, force: false }));
                  setIsDeleting(false);
                  if (removeDocumentByAdminAsync.rejected.match(result)) {
                    setDeleteError(
                      isDocumentAttached(result.payload)
                        ? 'Not deleted: clients are still attached to this document.'
                        : `Not deleted: ${getErrorMessage(result.payload)}`,
                    );
                    return;
                  }
                  navigate(`..`, { replace: true });
                }}
              >
                {isDeleting ? 'Deleting…' : 'Yes, delete'}
              </Button>
            </Button.Box>
          </Modal.Bottom>
        </Modal>
      )}
      {isCompactModalOpen && (
        <Modal onClose={() => setIsCompactModalOpen(false)}>
          <Modal.Top>
            <Icon type="alert" className="orange_0" />
          </Modal.Top>
          <Modal.Content>
            <Modal.Title>
              {document && document.attachedClients > 0
                ? `Currently ${document.attachedClients} client(s) attached. Force compaction?`
                : 'Compaction was not performed. Retry with force?'}
            </Modal.Title>
          </Modal.Content>
          <Modal.Bottom>
            <Button.Box fullWidth>
              <Button
                outline
                onClick={() => {
                  setIsCompactModalOpen(false);
                }}
              >
                Cancel
              </Button>
              <Button
                color="primary"
                onClick={async () => {
                  setIsCompactModalOpen(false);
                  const result = await dispatch(compactDocumentAsync({ documentKey, force: true }));
                  if (compactDocumentAsync.fulfilled.match(result) && result.payload) {
                    setCompactSuccess(true);
                    await dispatch(getDocumentAsync({ documentKey }));
                  }
                }}
              >
                Force Compact
              </Button>
            </Button.Box>
          </Modal.Bottom>
        </Modal>
      )}
    </>
  );
}
