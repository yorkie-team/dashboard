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

import { useEffect, useCallback } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from 'app/hooks';
import {
  ProjectCreateFields,
  createProjectAsync,
  selectProjectCreate,
  selectProjectDetail,
  resetCreateSuccess,
} from './projectsSlice';
import { InputTextField, Button } from 'components';

// NOTE: These mirror the server rule for project names (`slug`, 2-30 chars,
// not a reserved name) so that people learn the rule before they submit.
const PROJECT_NAME_PATTERN = /^[a-z0-9\-._~]+$/;
const RESERVED_PROJECT_NAMES = ['new', 'default'];
const PROJECT_NAME_RULE = 'Use 2-30 lowercase letters, numbers, or - . _ ~';

export function RegisterForm() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const {
    register,
    formState: { errors: formErrors },
    handleSubmit,
    setError,
  } = useForm<ProjectCreateFields>({ mode: 'onChange' });
  const { isSuccess, error, status } = useAppSelector(selectProjectCreate);
  const { project } = useAppSelector(selectProjectDetail);
  const isSubmitting = status === 'loading';

  const onSubmit = useCallback(
    (data: ProjectCreateFields) => {
      if (isSubmitting) return;
      dispatch(createProjectAsync(data));
    },
    [dispatch, isSubmitting],
  );

  useEffect(() => {
    if (!error) return;
    setError(error.target, { type: 'custom', message: error.message }, { shouldFocus: true });
  }, [error, setError]);

  useEffect(() => {
    if (isSuccess) {
      // A new project has no data yet, so start where people connect their app.
      navigate(`../projects/${project?.name}/quickstart`);
      dispatch(resetCreateSuccess());
    }
  }, [dispatch, isSuccess, navigate, project]);

  const errorMessage = formErrors.projectName?.message;

  // TODO(hackerwins): Remove margin-top when other features are implemented.
  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <fieldset>
        <div className="create_project">
          <div className="setting_name" style={{ marginTop: 20 }}>
            <label htmlFor="projectName" id="projectName-label" className="create_project_label">
              Project name
            </label>
            <InputTextField
              id="projectName"
              label="Project name"
              blindLabel={true}
              placeholder="my-project"
              {...register('projectName', {
                required: 'Enter a project name.',
                minLength: { value: 2, message: 'Use at least 2 characters.' },
                maxLength: { value: 30, message: 'Use 30 characters or fewer.' },
                pattern: {
                  value: PROJECT_NAME_PATTERN,
                  message: 'Use only lowercase letters, numbers, and - . _ ~ (no spaces or capitals).',
                },
                validate: (value: string) =>
                  !RESERVED_PROJECT_NAMES.includes(value) || `"${value}" is reserved. Choose another name.`,
              })}
              autoComplete="off"
              autoFocus
              aria-labelledby="projectName-label"
              aria-invalid={errorMessage ? true : undefined}
              aria-describedby="projectName-desc"
              state={errorMessage ? 'error' : 'normal'}
              helperText={errorMessage || PROJECT_NAME_RULE}
              large
            />
            {/* Description only: the helper text below already announces errors as an alert. */}
            <p id="projectName-desc" className="blind">
              {errorMessage || PROJECT_NAME_RULE}
            </p>
          </div>
        </div>
        <Button.Box>
          <Button type="submit" className="orange_0" disabled={isSubmitting} aria-busy={isSubmitting || undefined}>
            {isSubmitting ? 'Creating...' : 'Create'}
          </Button>
        </Button.Box>
      </fieldset>
    </form>
  );
}
