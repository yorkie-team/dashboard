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

import { PayloadAction, createSlice } from '@reduxjs/toolkit';
import { RootState } from 'app/store';
import { describeError, ErrorAction, ErrorInput } from './errorCopy';

export interface GlobalErrorState {
  code: number | null;
  title: string | null;
  message: string | null;
  action: ErrorAction;
  // detail is the raw server message, shown collapsed for developers.
  detail: string | null;
}

const initialState: GlobalErrorState = {
  code: null,
  title: null,
  message: null,
  action: null,
  detail: null,
};

export const globalErrorSlice = createSlice({
  name: 'globalError',
  initialState,
  reducers: {
    setGlobalError: (state, action: PayloadAction<ErrorInput>) => {
      const { statusCode, errorMessage, errorCode } = action.payload;
      const copy = describeError(action.payload);
      state.code = statusCode;
      state.title = copy.title;
      state.message = copy.message;
      state.action = copy.action;
      state.detail = [errorMessage, errorCode && `(${errorCode})`].filter(Boolean).join(' ') || null;
    },
    resetGlobalError: () => initialState,
  },
});

export const { setGlobalError, resetGlobalError } = globalErrorSlice.actions;

export const selectGlobalError = (state: RootState) => state.globalError;

export default globalErrorSlice.reducer;
