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

import { createSlice } from '@reduxjs/toolkit';
import { createAppThunk } from 'app/appThunk';
import { RootState } from 'app/store';
import {
  listProjects,
  getProject,
  createProject,
  updateProject,
  Project,
  UpdatableProjectFields,
  getProjectStats,
  interceptor,
} from 'api';
import {
  RPCStatusCode,
  AuthWebhookMethod,
  EventWebhookEvent,
  RPCError,
  ProjectStats,
  DATE_RANGE_OPTIONS,
} from 'api/types';

export interface ProjectsState {
  list: {
    projects: Array<Project>;
    status: 'idle' | 'loading' | 'failed';
    isInitialized: boolean;
  };
  detail: {
    project: Project | null;
    status: 'idle' | 'loading' | 'failed';
  };
  current: {
    project: Project | null;
    status: 'idle' | 'loading' | 'failed';
    // requestedName is the project name of the latest request, so a failure (and a late
    // response) can be tied to the URL that asked for it.
    requestedName: string | null;
    // errorCode is the RPC status code of a failed request, or null for a non-RPC error.
    errorCode: number | null;
  };
  create: {
    status: 'idle' | 'loading' | 'failed';
    error: {
      target: keyof ProjectCreateFields;
      message: string;
    } | null;
    isSuccess: boolean;
  };
  update: {
    status: 'idle' | 'loading' | 'failed';
    error: {
      target: keyof ProjectUpdateFields;
      message: string;
    } | null;
    isSuccess: boolean;
  };
  stats: {
    stats: ProjectStats | null;
    status: 'idle' | 'loading' | 'failed';
  };
}

export type ProjectCreateFields = {
  projectName: string;
};

export type ProjectUpdateFields = {
  name: string;
  authWebhookURL: string;
  authWebhookMethods: Array<AuthWebhookMethod>;
  eventWebhookURL: string;
  eventWebhookEvents: Array<EventWebhookEvent>;
  clientDeactivateThreshold: string;
  channelSessionTtl: string;
  channelBatchWindow: string;
  snapshotThreshold: number;
  snapshotInterval: number;
  maxSubscribersPerDocument: number;
  maxAttachmentsPerDocument: number;
  maxSizePerDocument: number;
  removeOnDetach: boolean;
  autoRevisionEnabled: boolean;
  allowedOrigins: string;
};

const initialState: ProjectsState = {
  list: {
    projects: [],
    status: 'idle',
    isInitialized: false,
  },
  detail: {
    project: null,
    status: 'idle',
  },
  current: {
    project: null,
    status: 'idle',
    requestedName: null,
    errorCode: null,
  },
  create: {
    status: 'idle',
    error: null,
    isSuccess: false,
  },
  update: {
    status: 'idle',
    error: null,
    isSuccess: false,
  },
  stats: {
    status: 'idle',
    stats: null,
  },
};

export const listProjectsAsync = createAppThunk<Array<Project>, void>(
  'projects/listDocuments',
  async (): Promise<Array<Project>> => {
    const projects = await listProjects();
    return projects;
  },
  {
    // Both project switchers and the project list ask on mount; one request is enough.
    condition: (_, { getState }) => (getState() as RootState).projects.list.status !== 'loading',
  },
);

export const getProjectAsync = createAppThunk<Project, string>(
  'projects/getProject',
  async (name): Promise<Project> => {
    const project = await getProject(name);
    return project;
  },
  {
    // Several components ask for the project on mount; one request at a time is enough.
    condition: (name, { getState }) => {
      const { detail, current } = (getState() as RootState).projects;
      if (detail.status === 'loading') return false;
      // setCurrentProjectAsync fills the detail too.
      return !(current.status === 'loading' && current.requestedName === name);
    },
  },
);

export const createProjectAsync = createAppThunk<Project, ProjectCreateFields>(
  'projects/createProject',
  async ({ projectName }) => {
    const project = await createProject(projectName);
    return project;
  },
);

export const updateProjectAsync = createAppThunk<Project, { id: string; fields: UpdatableProjectFields }>(
  'projects/updateProject',
  async ({ id, fields }) => {
    const project = await updateProject(id, fields);
    return project;
  },
);

export const getProjectStatsAsync = createAppThunk<ProjectStats, keyof typeof DATE_RANGE_OPTIONS>(
  'projects/getStats',
  async (dateRange) => {
    return await getProjectStats(dateRange);
  },
);

// Set current project and configure interceptor for project-specific API calls
export const setCurrentProjectAsync = createAppThunk<Project, string>(
  'projects/setCurrentProject',
  async (projectName, { getState }): Promise<Project> => {
    const project = await getProject(projectName);

    // The user may have switched to another project while this one was loading. The reducer
    // drops the stale response, so the interceptor must not switch to it either, or
    // project-scoped calls would go to a project other than the one on screen.
    if ((getState() as RootState).projects.current.requestedName !== projectName) {
      return project;
    }

    // Authenticate project-scoped calls with the secret key, or with the
    // session and the project name when the user's role cannot read the key.
    interceptor.setProject(project.name, project.secretKey);

    return project;
  },
  {
    condition: (name, { getState }) => {
      const { current } = (getState() as RootState).projects;
      return !(current.status === 'loading' && current.requestedName === name);
    },
  },
);

// Clear current project and reset interceptor
export const clearCurrentProject = createAppThunk<void, void>('projects/clearCurrentProject', async () => {
  interceptor.clearProject();
});

// isStaleDetail reports whether a project detail response is for a project other than the
// one the user asked for last.
function isStaleDetail(state: ProjectsState, name: string): boolean {
  return state.current.requestedName !== null && state.current.requestedName !== name;
}

export const projectsSlice = createSlice({
  name: 'projects',
  initialState,
  reducers: {
    resetCreateSuccess: (state) => {
      state.create.isSuccess = false;
    },
    resetUpdateSuccess: (state) => {
      state.update.isSuccess = false;
    },
    resetProjectDetail: (state) => {
      state.detail.project = null;
      state.detail.status = 'idle';
    },
    resetProjectsInitialized: (state) => {
      state.list.isInitialized = false;
      state.list.status = 'idle';
    },
  },
  extraReducers: (builder) => {
    builder.addCase(listProjectsAsync.pending, (state) => {
      state.list.status = 'loading';
    });
    builder.addCase(listProjectsAsync.fulfilled, (state, action) => {
      state.list.status = 'idle';
      state.list.projects = action.payload;
      state.list.isInitialized = true;
    });
    builder.addCase(listProjectsAsync.rejected, (state, action) => {
      state.list.status = 'failed';

      // Don't mark as initialized if it's an authentication error
      // so it can retry after user logs in
      const error = action.payload?.error;
      if (error instanceof RPCError) {
        const statusCode = Number(error.code);
        if (statusCode === RPCStatusCode.UNAUTHENTICATED) {
          // Keep isInitialized as false for auth errors to allow retry after login
          return;
        }
      }

      // ProjectList shows the failure in place with a retry button.
      action.meta.isHandledError = true;
      state.list.isInitialized = true;
    });
    builder.addCase(getProjectAsync.pending, (state) => {
      state.detail.status = 'loading';
    });
    builder.addCase(getProjectAsync.fulfilled, (state, action) => {
      state.detail.status = 'idle';
      // A late response for a project the user already left must not replace the detail of
      // the current one, or Settings would save the fields into the wrong project.
      if (isStaleDetail(state, action.meta.arg)) return;
      state.detail.project = action.payload;
    });
    builder.addCase(getProjectAsync.rejected, (state, action) => {
      state.detail.status = isStaleDetail(state, action.meta.arg) ? 'idle' : 'failed';
    });
    builder.addCase(getProjectStatsAsync.pending, (state) => {
      state.stats.status = 'loading';
    });
    builder.addCase(getProjectStatsAsync.fulfilled, (state, action) => {
      state.stats.status = 'idle';
      state.stats.stats = action.payload;
    });
    builder.addCase(getProjectStatsAsync.rejected, (state, action) => {
      state.stats.status = 'failed';
      // The global handler signs the user out of an expired session.
      const error = action.payload?.error;
      if (error instanceof RPCError && Number(error.code) === RPCStatusCode.UNAUTHENTICATED) return;
      // Overview shows the failure in place with a retry button; a modal would cover it.
      action.meta.isHandledError = true;
    });
    builder.addCase(createProjectAsync.pending, (state) => {
      state.create.status = 'loading';
      state.create.error = null;
    });
    builder.addCase(createProjectAsync.fulfilled, (state, action) => {
      state.create.status = 'idle';
      state.create.isSuccess = true;
      state.detail.project = action.payload;
      // Add the new project to the list
      state.list.projects.unshift(action.payload);
    });
    builder.addCase(createProjectAsync.rejected, (state, action) => {
      state.create.status = 'failed';
      const error = action.payload!.error;
      if (!(error instanceof RPCError)) {
        return;
      }
      const statusCode = Number(error.code);
      if (statusCode === RPCStatusCode.ALREADY_EXISTS) {
        state.create.error = {
          target: 'projectName',
          message: 'The project name is already in use.',
        };
        action.meta.isHandledError = true;
        return;
      } else if (statusCode === RPCStatusCode.INVALID_ARGUMENT) {
        for (const { field, description } of error.details!) {
          if (field === 'Name') {
            state.create.error = {
              target: 'projectName',
              message: description,
            };
          }
        }
        action.meta.isHandledError = true;
        return;
      }
    });
    builder.addCase(updateProjectAsync.pending, (state) => {
      state.update.status = 'loading';
      state.update.error = null;
    });
    builder.addCase(updateProjectAsync.fulfilled, (state, action) => {
      state.update.status = 'idle';
      state.update.isSuccess = true;
      state.detail.project = action.payload;
      // Update the project in the list
      const projectIndex = state.list.projects.findIndex((p) => p.id === action.payload.id);
      if (projectIndex !== -1) {
        state.list.projects[projectIndex] = action.payload;
      }
    });
    builder.addCase(updateProjectAsync.rejected, (state, action) => {
      state.update.status = 'failed';
      const error = action.payload!.error;
      if (!(error instanceof RPCError)) {
        return;
      }
      const statusCode = Number(error.code);
      if (statusCode === RPCStatusCode.ALREADY_EXISTS) {
        state.update.error = {
          target: 'name',
          message: 'The project name is already in use.',
        };
        action.meta.isHandledError = true;
        return;
      } else if (statusCode === RPCStatusCode.INVALID_ARGUMENT) {
        for (const { field, description } of error.details!) {
          if (field === 'Name') {
            state.update.error = {
              target: 'name',
              message: description,
            };
          } else if (field === 'AuthWebhookURL') {
            state.update.error = {
              target: 'authWebhookURL',
              message: description,
            };
          } else if (field === 'AuthWebhookMethods') {
            state.update.error = {
              target: 'authWebhookMethods',
              message: description,
            };
          } else if (field === 'EventWebhookURL') {
            state.update.error = {
              target: 'eventWebhookURL',
              message: description,
            };
          } else if (field === 'EventWebhookEvents') {
            state.update.error = {
              target: 'eventWebhookEvents',
              message: description,
            };
          } else if (field === 'SnapshotThreshold') {
            state.update.error = {
              target: 'snapshotThreshold',
              message: description,
            };
          } else if (field === 'SnapshotInterval') {
            state.update.error = {
              target: 'snapshotInterval',
              message: description,
            };
          } else if (field === 'ClientDeactivateThreshold') {
            state.update.error = {
              target: 'clientDeactivateThreshold',
              message: description,
            };
          } else if (field === 'ChannelSessionTTL') {
            state.update.error = {
              target: 'channelSessionTtl',
              message: description,
            };
          } else if (field === 'ChannelBatchWindow') {
            state.update.error = {
              target: 'channelBatchWindow',
              message: description,
            };
          } else if (field === 'MaxSubscribersPerDocument') {
            state.update.error = {
              target: 'maxSubscribersPerDocument',
              message: description,
            };
          } else if (field === 'MaxAttachmentsPerDocument') {
            state.update.error = {
              target: 'maxAttachmentsPerDocument',
              message: description,
            };
          } else if (field === 'MaxSizePerDocument') {
            state.update.error = {
              target: 'maxSizePerDocument',
              message: description,
            };
          } else if (field === 'RemoveOnDetach') {
            state.update.error = {
              target: 'removeOnDetach',
              message: description,
            };
          } else if (field === 'AllowedOrigins') {
            state.update.error = {
              target: 'allowedOrigins',
              message: description,
            };
          }
        }
        // Errors without a known field (e.g. a value the server cannot decode) fall through to
        // the global error modal instead of being silently swallowed.
        if (state.update.error) {
          action.meta.isHandledError = true;
        }
        return;
      }
    });
    builder.addCase(setCurrentProjectAsync.pending, (state, action) => {
      state.current.status = 'loading';
      state.current.requestedName = action.meta.arg;
      state.current.errorCode = null;
    });
    builder.addCase(setCurrentProjectAsync.fulfilled, (state, action) => {
      // A response for a project the user already left must not replace the newer one.
      if (action.meta.arg !== state.current.requestedName) return;
      state.current.status = 'idle';
      state.current.project = action.payload;
      // The same response is the project detail, so pages need not fetch it again.
      state.detail.project = action.payload;
      state.detail.status = 'idle';
    });
    builder.addCase(setCurrentProjectAsync.rejected, (state, action) => {
      const error = action.payload?.error;
      const statusCode = error instanceof RPCError ? Number(error.code) : null;
      if (statusCode === RPCStatusCode.UNAUTHENTICATED) {
        // The global handler signs the user out.
        state.current.status = 'failed';
        return;
      }
      // ProjectPageTemplate shows the failure in place of the project pages.
      action.meta.isHandledError = true;
      if (action.meta.arg !== state.current.requestedName) return;
      state.current.status = 'failed';
      state.current.project = null;
      state.current.errorCode = statusCode;
    });
    builder.addCase(clearCurrentProject.fulfilled, (state) => {
      state.current.project = null;
      state.current.status = 'idle';
      state.current.requestedName = null;
      state.current.errorCode = null;
    });
  },
});

export const { resetCreateSuccess, resetUpdateSuccess, resetProjectDetail, resetProjectsInitialized } =
  projectsSlice.actions;

export const selectProjectList = (state: RootState) => state.projects.list;
export const selectProjectDetail = (state: RootState) => state.projects.detail;
export const selectCurrentProject = (state: RootState) => state.projects.current;
export const selectProjectCreate = (state: RootState) => state.projects.create;
export const selectProjectUpdate = (state: RootState) => state.projects.update;
export const selectProjectStats = (state: RootState) => state.projects.stats;

export default projectsSlice.reducer;
