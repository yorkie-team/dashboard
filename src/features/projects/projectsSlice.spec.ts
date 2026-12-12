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

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import { FieldViolation, RPCError, RPCStatusCode } from 'api/types';
import { Project, getProject, interceptor } from 'api';
import projectsReducer, {
  updateProjectAsync,
  setCurrentProjectAsync,
  getProjectAsync,
  getProjectStatsAsync,
} from './projectsSlice';

vi.mock('api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('api')>()),
  getProject: vi.fn(),
  interceptor: { setProject: vi.fn(), clearProject: vi.fn() },
}));

const rejectUpdate = (code: RPCStatusCode, details: Array<FieldViolation> = []) => {
  const error = new RPCError(String(code), 'rejected', details);
  const action = updateProjectAsync.rejected(
    null,
    'request-id',
    { id: 'project-id', fields: { maxSizePerDocument: 1 } },
    { error },
    { isHandledError: false },
  );
  const state = projectsReducer(undefined, action);
  return { error: state.update.error, isHandledError: action.meta.isHandledError };
};

describe('updateProjectAsync.rejected', () => {
  it('maps a server field violation onto its form field', () => {
    // The server names fields after its Go struct fields.
    const result = rejectUpdate(RPCStatusCode.INVALID_ARGUMENT, [
      { field: 'MaxSizePerDocument', description: 'too large' },
    ]);

    expect(result.error).toEqual({ target: 'maxSizePerDocument', message: 'too large' });
    expect(result.isHandledError).toBe(true);
  });

  it('leaves an invalid argument without a known field to the global error modal', () => {
    // e.g. a value the server cannot decode, which comes back without field details.
    const result = rejectUpdate(RPCStatusCode.INVALID_ARGUMENT);

    expect(result.error).toBeNull();
    expect(result.isHandledError).toBe(false);
  });

  it('maps a duplicated project name onto the name field', () => {
    const result = rejectUpdate(RPCStatusCode.ALREADY_EXISTS);

    expect(result.error).toEqual({ target: 'name', message: 'The project name is already in use.' });
    expect(result.isHandledError).toBe(true);
  });
});

describe('setCurrentProjectAsync', () => {
  const project = { id: 'id-b', name: 'b' } as Project;
  const pending = (name: string) => setCurrentProjectAsync.pending('req', name);
  const reject = (name: string, code: RPCStatusCode) =>
    setCurrentProjectAsync.rejected(
      null,
      'req',
      name,
      { error: new RPCError(String(code), 'x') },
      { isHandledError: false },
    );

  it('fills the project detail from the same response', () => {
    let state = projectsReducer(undefined, pending('b'));
    state = projectsReducer(state, setCurrentProjectAsync.fulfilled(project, 'req', 'b'));

    expect(state.current.project).toEqual(project);
    expect(state.detail.project).toEqual(project);
  });

  it('records a missing project for the page and keeps it out of the global modal', () => {
    const action = reject('nope', RPCStatusCode.NOT_FOUND);
    const state = projectsReducer(projectsReducer(undefined, pending('nope')), action);

    expect(state.current).toMatchObject({
      status: 'failed',
      requestedName: 'nope',
      errorCode: RPCStatusCode.NOT_FOUND,
    });
    expect(action.meta.isHandledError).toBe(true);
  });

  it('leaves an expired session to the global handler', () => {
    const action = reject('b', RPCStatusCode.UNAUTHENTICATED);
    projectsReducer(projectsReducer(undefined, pending('b')), action);

    expect(action.meta.isHandledError).toBe(false);
  });

  it('ignores a late response for a project the user already left', () => {
    let state = projectsReducer(undefined, pending('a'));
    state = projectsReducer(state, pending('b'));
    state = projectsReducer(state, setCurrentProjectAsync.fulfilled({ id: 'id-a', name: 'a' } as Project, 'req', 'a'));

    expect(state.current.project).toBeNull();
    expect(state.current.status).toBe('loading');
  });
});

describe('setCurrentProjectAsync and the interceptor', () => {
  beforeEach(() => {
    vi.mocked(interceptor.setProject).mockClear();
  });

  it('keeps the interceptor on the latest project when an earlier one answers last', async () => {
    const resolvers: Record<string, (p: Project) => void> = {};
    vi.mocked(getProject).mockImplementation(
      (name: string) => new Promise<Project>((resolve) => (resolvers[name] = resolve)),
    );
    const store = configureStore({ reducer: { projects: projectsReducer } });

    const a = store.dispatch(setCurrentProjectAsync('a'));
    const b = store.dispatch(setCurrentProjectAsync('b'));
    resolvers.b({ id: 'id-b', name: 'b', secretKey: 'key-b' } as Project);
    await b;
    resolvers.a({ id: 'id-a', name: 'a', secretKey: 'key-a' } as Project);
    await a;

    expect(interceptor.setProject).toHaveBeenCalledTimes(1);
    expect(interceptor.setProject).toHaveBeenLastCalledWith('b', 'key-b');
    expect(store.getState().projects.current.project?.name).toBe('b');
  });
});

describe('getProjectAsync', () => {
  const projectA = { id: 'id-a', name: 'a' } as Project;
  const projectB = { id: 'id-b', name: 'b' } as Project;

  // The user opens a, a page asks for its detail, and the user switches to b before it answers.
  const switchedToB = () => {
    let state = projectsReducer(undefined, setCurrentProjectAsync.pending('r1', 'a'));
    state = projectsReducer(state, setCurrentProjectAsync.fulfilled(projectA, 'r1', 'a'));
    state = projectsReducer(state, getProjectAsync.pending('r2', 'a'));
    state = projectsReducer(state, setCurrentProjectAsync.pending('r3', 'b'));
    return projectsReducer(state, setCurrentProjectAsync.fulfilled(projectB, 'r3', 'b'));
  };

  it('ignores a late detail of a project the user already left', () => {
    const state = projectsReducer(switchedToB(), getProjectAsync.fulfilled(projectA, 'r2', 'a'));

    expect(state.detail.project).toEqual(projectB);
    expect(state.detail.status).toBe('idle');
  });

  it('does not mark the current detail failed for a late error of another project', () => {
    const state = projectsReducer(
      switchedToB(),
      getProjectAsync.rejected(null, 'r2', 'a', { error: new Error('x') }, { isHandledError: false }),
    );

    expect(state.detail.project).toEqual(projectB);
    expect(state.detail.status).toBe('idle');
  });

  it('fills the detail of the current project', () => {
    let state = projectsReducer(undefined, setCurrentProjectAsync.pending('r1', 'a'));
    state = projectsReducer(state, setCurrentProjectAsync.fulfilled(projectA, 'r1', 'a'));
    state = projectsReducer(state, getProjectAsync.pending('r2', 'a'));
    state = projectsReducer(state, getProjectAsync.fulfilled(projectA, 'r2', 'a'));

    expect(state.detail.project).toEqual(projectA);
  });
});

describe('getProjectStatsAsync.rejected', () => {
  const reject = (code: RPCStatusCode) => {
    const action = getProjectStatsAsync.rejected(
      null,
      'req',
      'oneweek',
      { error: new RPCError(String(code), 'x') },
      { isHandledError: false },
    );
    const state = projectsReducer(undefined, action);
    return { status: state.stats.status, isHandledError: action.meta.isHandledError };
  };

  it('leaves the failure to the inline notice of Overview', () => {
    expect(reject(RPCStatusCode.UNAVAILABLE)).toEqual({ status: 'failed', isHandledError: true });
  });

  it('leaves an expired session to the global handler', () => {
    expect(reject(RPCStatusCode.UNAUTHENTICATED)).toEqual({ status: 'failed', isHandledError: false });
  });
});
