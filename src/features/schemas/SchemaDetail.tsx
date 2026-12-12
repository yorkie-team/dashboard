/*
 * Copyright 2025 The Yorkie Authors. All rights reserved.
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
import { Link, useNavigate, useParams, useLocation } from 'react-router-dom';
import CodeMirror from '@uiw/react-codemirror';
import { javascript } from '@codemirror/lang-javascript';
import { EditorView } from '@codemirror/view';
import { Prec } from '@codemirror/state';
import classNames from 'classnames';
import { fromUnixTime, format } from 'date-fns';

import { Button, CopyButton, Icon, InputTextField, Popover, Dropdown, Modal } from 'components';
import { useAppDispatch, useAppSelector } from 'app/hooks';
import { selectPreferences } from 'features/users/usersSlice';
import { linter, lintGutter, Diagnostic } from '@codemirror/lint';
import { useForm } from 'react-hook-form';
import {
  selectSchemaCreate,
  resetCreateSuccess,
  createSchemaAsync,
  SchemaCreateFields,
  getSchemasAsync,
  selectSchemaDetail,
  resetDetailSuccess,
  listSchemasAsync,
  removeSchemaAsync,
  resetRemoveError,
  selectSchemaRemove,
} from './schemasSlice';
import { selectCurrentProject } from 'features/projects/projectsSlice';
import { schemaEditorTheme } from './editorTheme';
import { checkSchema, SchemaProblem } from './schemaCheck';

const INITIAL_BODY = `// Document is the root of the document.
// Every schema must have a Document type.
type Document = {
  title: string;
  version: integer;
};
`;

// Diagnostics can point past the end of a line (e.g. at <EOF>); keep them inside the document.
const toOffset = (view: EditorView, line: number, column: number) => {
  const { doc } = view.state;
  const docLine = doc.line(Math.min(Math.max(line, 1), doc.lines));
  return Math.min(docLine.from + column, docLine.to);
};

const yorkieLinter = linter((view): Array<Diagnostic> => {
  return checkSchema(view.state.doc.toString()).problems.map((problem) => {
    const from = toOffset(view, problem.line, problem.column);
    return {
      from,
      to: Math.max(from, toOffset(view, problem.endLine, problem.endColumn)),
      message: problem.message,
      severity: 'error',
    };
  });
});

// Tab indents inside the editor, so the name and the way out both have to be announced.
const EDITOR_HINT_ID = 'schema-editor-hint';
const PROBLEMS_ID = 'schema-problems';
const editorName = EditorView.contentAttributes.of({ 'aria-label': 'Schema definition' });

// CodeMirror lets Esc then Tab leave the editor, but only when nothing else
// handles the Esc first (an open completion list, a selection). Arm it here,
// ahead of those handlers, and let them run too, so the hint is always true.
const escapeThenTab = Prec.highest(
  EditorView.domEventHandlers({
    keydown(event, view) {
      if (event.key === 'Escape') view.setTabFocusMode(2000);
      return false;
    },
  }),
);

const scrollStyle = EditorView.theme({
  '.cm-scroller': {
    overflowY: 'scroll',
  },
  '.cm-scroller::-webkit-scrollbar': {
    width: '3px',
    height: '3px',
  },
  '.cm-scroller::-webkit-scrollbar-thumb': {
    background: 'var(--orange-alpha-dark)',
    borderRadius: '2px',
  },
});

export function SchemaDetail() {
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useAppDispatch();
  const { schemaName } = useParams();
  const { theme } = useAppSelector(selectPreferences);
  const editorTheme = useMemo(() => schemaEditorTheme(theme.darkMode), [theme.darkMode]);
  const { isSuccess, error } = useAppSelector(selectSchemaCreate);
  const { schemas, status: detailStatus } = useAppSelector(selectSchemaDetail);
  const { status: removeStatus, error: removeError } = useAppSelector(selectSchemaRemove);
  const { use24HourClock } = useAppSelector(selectPreferences);
  const { project: currentProject } = useAppSelector(selectCurrentProject);
  const [schemaVersion, setSchemaVersion] = useState<number>(0);
  const [schemaBody, setSchemaBody] = useState(INITIAL_BODY);
  const [createdSchemaName, setCreatedSchemaName] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [optionOpened, setOptionOpened] = useState(false);
  const [versionOpened, setVersionOpened] = useState(false);
  const editorViewRef = useRef<EditorView | null>(null);
  const latest = schemas.length > 0 ? schemas[0] : null;
  // An existing schema is still loading: lay out its page, not the create form, so nothing jumps when it arrives.
  const pending = !latest && !!schemaName && detailStatus !== 'failed';
  const schemaEditable = !latest || schemaVersion === latest.version;
  const schemaKey = latest ? `${latest.name}@${schemaVersion}` : pending ? `${schemaName}@1` : '';
  const problems = useMemo(
    () => (schemaEditable ? checkSchema(schemaBody).problems : []),
    [schemaBody, schemaEditable],
  );
  // Saving the latest body again would only add an identical version.
  const unchanged = !!latest && schemaBody === latest.body;

  const {
    register,
    formState: { errors: formErrors },
    handleSubmit,
    setError,
    reset,
  } = useForm<SchemaCreateFields>();

  useEffect(() => {
    if (!currentProject || !schemaName) {
      dispatch(resetDetailSuccess());
      return;
    }

    dispatch(getSchemasAsync({ schemaName }));
  }, [currentProject, schemaName]);

  useEffect(() => {
    reset();
    if (schemas.length > 0) {
      setSchemaBody(schemas[0].body);
      setSchemaVersion(schemas[0].version);
    } else {
      setSchemaBody(INITIAL_BODY);
      setSchemaVersion(0);
      setCreatedSchemaName(null);
    }
  }, [schemas]);

  useEffect(() => {
    if (!error) return;

    setError(error.target, { type: 'custom', message: error.message }, { shouldFocus: true });
  }, [error, setError]);

  useEffect(() => {
    if (isSuccess && createdSchemaName) {
      dispatch(resetCreateSuccess());
      dispatch(resetDetailSuccess());
      dispatch(listSchemasAsync());
      dispatch(getSchemasAsync({ schemaName: createdSchemaName }));
      navigate(`${location.pathname.substring(0, location.pathname.lastIndexOf('/'))}/${createdSchemaName}`);
    }
  }, [isSuccess, createdSchemaName, navigate, location]);

  useEffect(() => {
    return () => {
      dispatch(resetCreateSuccess());
      dispatch(resetDetailSuccess());
    };
  }, []);

  const onChange = useCallback((value: string) => setSchemaBody(value), []);

  const jumpTo = useCallback((problem: SchemaProblem) => {
    const view = editorViewRef.current;
    if (!view) return;
    view.dispatch({ selection: { anchor: toOffset(view, problem.line, problem.column) }, scrollIntoView: true });
    view.focus();
  }, []);

  const showVersion = useCallback(
    (version: number) => {
      reset();
      setSchemaVersion(version);
      setSchemaBody(schemas.find((schema) => schema.version === version)?.body || '');
    },
    [reset, schemas],
  );

  const onSubmit = useCallback(
    (data: SchemaCreateFields) => {
      const { problems: found, ruleset } = checkSchema(schemaBody);
      if (!ruleset) {
        if (found.length > 0) jumpTo(found[0]);
        return;
      }
      const schemaData = {
        name: latest ? latest.name : data.name,
        version: latest ? latest.version + 1 : 1,
        body: schemaBody,
        ruleset,
      };

      setCreatedSchemaName(schemaData.name);
      dispatch(createSchemaAsync(schemaData));
    },
    [dispatch, schemaBody, latest, jumpTo],
  );

  const closeDeleteModal = useCallback(() => {
    setIsModalOpen(false);
    dispatch(resetRemoveError());
  }, [dispatch]);

  const deleteVersion = useCallback(async () => {
    const result = await dispatch(removeSchemaAsync({ schemaName: schemaName!, version: schemaVersion }));
    // On failure the modal stays open and shows why.
    if (removeSchemaAsync.rejected.match(result)) return;

    closeDeleteModal();
    dispatch(listSchemasAsync());
    if (schemas.length > 1) {
      dispatch(getSchemasAsync({ schemaName: schemaName! }));
    } else {
      navigate(`..`, { replace: true });
    }
  }, [dispatch, schemaName, schemaVersion, schemas.length, closeDeleteModal, navigate]);

  const formatDate = (createdAt: number) =>
    format(
      fromUnixTime(createdAt),
      `MMM d${new Date().getFullYear() === fromUnixTime(createdAt).getFullYear() ? '' : ', yyyy'}, ${use24HourClock ? 'HH:mm' : 'h:mm a'}`,
    );

  // A read-only version takes no focus from Tab, so it has no exit to describe.
  const hasProblems = problems.length > 0;
  const editorExtensions = useMemo(
    () => [
      javascript({ typescript: true }),
      yorkieLinter,
      lintGutter(),
      scrollStyle,
      editorName,
      ...(schemaEditable
        ? [
            escapeThenTab,
            EditorView.contentAttributes.of({
              'aria-describedby': hasProblems ? `${PROBLEMS_ID} ${EDITOR_HINT_ID}` : EDITOR_HINT_ID,
              'aria-invalid': hasProblems ? 'true' : 'false',
            }),
          ]
        : []),
    ],
    [schemaEditable, hasProblems],
  );

  return (
    <>
      <div className="detail_content schema_detail">
        <form onSubmit={handleSubmit(onSubmit)} className={classNames('schema_form', { is_pending: pending })}>
          <div className="document_header">
            <div className="title_box">
              <Link to="../" className="btn_back" aria-label="Back to schemas">
                <Icon type="arrowBack" />
              </Link>
              <div className="title_inner schema_title_inner">
                {latest || pending ? (
                  <>
                    <strong className="title">{latest ? latest.name : schemaName}</strong>
                    <div className="filter_item">
                      <Popover opened={versionOpened} onChange={setVersionOpened}>
                        <Popover.Target>
                          <button
                            type="button"
                            className="btn btn_small filter_desc"
                            aria-label={`Version v${schemaVersion}${schemaEditable ? ', latest' : ''}`}
                          >
                            <span className="text">v{latest ? schemaVersion : 1}</span>
                            <Icon type="arrow" className="icon_arrow" />
                          </button>
                        </Popover.Target>
                        <Popover.Dropdown>
                          <Dropdown>
                            <Dropdown.List>
                              {schemas.map(({ version, createdAt }) => (
                                <Dropdown.Item
                                  key={version}
                                  selected={schemaVersion === version}
                                  onClick={() => {
                                    showVersion(version);
                                    setVersionOpened(false);
                                  }}
                                >
                                  {schemaVersion === version && <Icon type="check" color="orange_0" />}
                                  <Dropdown.Text>
                                    v{version}
                                    {version === latest?.version && <span className="badge">latest</span>}
                                    <span className="schema_version_date">{formatDate(createdAt)}</span>
                                  </Dropdown.Text>
                                </Dropdown.Item>
                              ))}
                            </Dropdown.List>
                          </Dropdown>
                        </Popover.Dropdown>
                      </Popover>
                    </div>
                  </>
                ) : (
                  <InputTextField
                    id="name"
                    label="Schema name"
                    placeholder="e.g. todo"
                    {...register('name', {
                      required: 'The schema name is required',
                    })}
                    autoComplete="off"
                    autoFocus
                    state={formErrors.name ? 'error' : 'normal'}
                    helperText={(formErrors.name && formErrors.name.message) || ''}
                  />
                )}
                {latest && (
                  <Popover opened={optionOpened} onChange={setOptionOpened}>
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
                            onClick={() => {
                              // Close the menu first, or it keeps the Esc key from the modal.
                              setOptionOpened(false);
                              setIsModalOpen(true);
                            }}
                          >
                            <Dropdown.Text highlight>Delete v{schemaVersion}</Dropdown.Text>
                          </Dropdown.Item>
                        </Dropdown.List>
                      </Dropdown>
                    </Popover.Dropdown>
                  </Popover>
                )}
              </div>
            </div>
            {(latest || pending) && (
              <div className="schema_usage">
                <code className="schema_key">{schemaKey}</code>
                <CopyButton value={schemaKey} timeout={1000}>
                  {({ copied, copy }) => (
                    <span className="schema_copy">
                      <Button
                        size="sm"
                        icon={<Icon type="copy" />}
                        color="toggle"
                        outline
                        onClick={copy}
                        aria-label={`Copy schema key ${schemaKey}`}
                      />
                      {copied && (
                        <span className="toast_box shadow_l" role="status">
                          <Icon type="check" />
                          Copied
                        </span>
                      )}
                    </span>
                  )}
                </CopyButton>
                <p className="schema_usage_desc">
                  Attach a document with <code>{`client.attach(doc, { schema: '${schemaKey}' })`}</code>
                </p>
              </div>
            )}
          </div>
          <div
            className={classNames('schema_editor_box input_box', {
              is_error: hasProblems,
            })}
          >
            <div className="schema_editor">
              <CodeMirror
                height="100%"
                style={{ height: '100%' }}
                theme={editorTheme}
                value={pending ? '' : schemaBody}
                onChange={onChange}
                extensions={editorExtensions}
                editable={schemaEditable && !pending}
                onCreateEditor={(view) => {
                  editorViewRef.current = view;
                }}
              />
            </div>
            {hasProblems && (
              <div id={PROBLEMS_ID} className="schema_problems" role="region" aria-label="Schema errors">
                <div className="input_guide">
                  <Icon type="input" />
                  <p className="input_guide_desc">
                    <button type="button" className="schema_problem" onClick={() => jumpTo(problems[0])}>
                      {problems.length === 1 ? '1 error' : `${problems.length} errors`} — line {problems[0].line}:{' '}
                      {problems[0].message}
                    </button>
                  </p>
                </div>
                {problems.length > 1 && (
                  <ul className="schema_problem_list">
                    {problems.slice(1).map((problem, i) => (
                      <li key={i}>
                        <button type="button" className="schema_problem" onClick={() => jumpTo(problem)}>
                          Line {problem.line}: {problem.message}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <div id={EDITOR_HINT_ID} hidden={!schemaEditable}>
              <p className="schema_editor_hint">
                Field types: string, integer, double, long, boolean, date, bytes, null, Array&lt;T&gt;, yorkie.Text,
                yorkie.Tree, yorkie.Counter, yorkie.Object, yorkie.Array. Add ? after a name for an optional field.
              </p>
              <p className="schema_editor_hint">Press Esc, then Tab to move focus out of the editor.</p>
            </div>
          </div>
          <div className="btn_area">
            {schemaEditable ? (
              <>
                <Button type="submit" color="primary" disabled={unchanged || pending}>
                  {latest ? `Save as v${latest.version + 1}` : pending ? 'Save as v2' : 'Create'}
                </Button>
                {(latest || pending) && (
                  <span className="desc">
                    {unchanged || pending
                      ? 'Edit the schema to save a new version.'
                      : `Documents attached with v${latest?.version} or earlier keep that version.`}
                  </span>
                )}
              </>
            ) : (
              <>
                <span className="desc">You are viewing v{schemaVersion}. Only the latest version can be edited.</span>
                <Button outline size="sm" onClick={() => latest && showVersion(latest.version)}>
                  Open latest (v{latest?.version})
                </Button>
              </>
            )}
          </div>
        </form>
      </div>
      {isModalOpen && (
        <Modal onClose={closeDeleteModal}>
          <Modal.Top>
            <Icon type="alert" className="red_0" />
          </Modal.Top>
          <Modal.Content>
            <Modal.Title>
              Delete v{schemaVersion} of {schemaName}?
            </Modal.Title>
            <Modal.Description>
              This action cannot be undone. This will permanently delete <strong>v{schemaVersion}</strong> of the{' '}
              <strong>{schemaName}</strong> schema
              {schemas.length > 1 ? '. Other versions stay.' : ', its only version, and the schema with it.'}
            </Modal.Description>
            {removeError && (
              <div className="input_box is_error schema_remove_error" role="alert">
                <div className="input_guide">
                  <Icon type="input" />
                  <p className="input_guide_desc">{removeError}</p>
                </div>
              </div>
            )}
          </Modal.Content>
          <Modal.Bottom>
            <Button.Box fullWidth>
              <Button outline onClick={closeDeleteModal}>
                {removeError ? 'Close' : 'No, cancel'}
              </Button>
              {!removeError && (
                <Button color="danger" onClick={deleteVersion} disabled={removeStatus === 'loading'}>
                  Yes, delete v{schemaVersion}
                </Button>
              )}
            </Button.Box>
          </Modal.Bottom>
        </Modal>
      )}
    </>
  );
}
