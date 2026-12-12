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

import { RPCStatusCode } from 'api/types';

export type ErrorAction = 'reload' | null;

export type ErrorCopy = {
  title: string;
  message: string;
  action: ErrorAction;
};

export type ErrorInput = {
  statusCode: number | null;
  errorMessage: string;
  // errorCode is the server's error code, e.g. `ErrDocumentAttached`.
  errorCode?: string;
  // actionType is the thunk type that failed, e.g. `documents/removeDocumentByAdmin`.
  actionType?: string;
};

// What the user was trying to do, keyed by thunk type. Used as the modal title.
const ACTION_TITLES: Record<string, string> = {
  'projects/listDocuments': "Couldn't load projects",
  'projects/getProject': "Couldn't open the project",
  'projects/setCurrentProject': "Couldn't open the project",
  'projects/getStats': "Couldn't load project usage",
  'projects/createProject': "Couldn't create the project",
  'projects/updateProject': "Couldn't save project settings",
  'documents/listDocuments': "Couldn't load documents",
  'documents/searchDocuments': "Couldn't search documents",
  'documents/getDocument': "Couldn't load the document",
  'documents/removeDocumentByAdmin': "Couldn't delete the document",
  'documents/compactDocument': "Couldn't compact the document",
  'documents/listRevisions': "Couldn't load revisions",
  'documents/getRevision': "Couldn't load the revision",
  'documents/restoreRevision': "Couldn't restore the revision",
  'channels/listChannels': "Couldn't load channels",
  'channels/getChannel': "Couldn't load the channel",
  'schemas/getSchemas': "Couldn't load schemas",
  'schemas/createSchema': "Couldn't save the schema",
  'schemas/removeSchema': "Couldn't delete the schema version",
  'members/listMembers': "Couldn't load members",
  'members/createInvite': "Couldn't create the invite link",
  'members/removeMember': "Couldn't remove the member",
  'members/updateMemberRole': "Couldn't change the member's role",
  'members/acceptInvite': "Couldn't accept the invite",
  'users/changePassword': "Couldn't change the password",
  'users/deleteAccount': "Couldn't delete the account",
};

// Fallback copy per status code: a title when the action is unknown, and one sentence that
// says what happened and what to do next.
const CODE_COPY: Partial<Record<RPCStatusCode, { title: string; message: string; action?: ErrorAction }>> = {
  [RPCStatusCode.CANCELLED]: {
    title: 'Request cancelled',
    message: 'The request was cancelled before it finished. Try again.',
  },
  [RPCStatusCode.INVALID_ARGUMENT]: {
    title: 'Invalid value',
    message: 'The server rejected one of the values. Check what you entered and try again.',
  },
  [RPCStatusCode.DEADLINE_EXCEEDED]: {
    title: 'Request timed out',
    message: 'The server took too long to respond. Wait a moment and try again.',
    action: 'reload',
  },
  [RPCStatusCode.NOT_FOUND]: {
    title: 'Not found',
    message: 'It may have been deleted or renamed. Reload the page to see the current state.',
  },
  [RPCStatusCode.ALREADY_EXISTS]: {
    title: 'Name already in use',
    message: 'Something with the same name already exists. Choose a different name.',
  },
  [RPCStatusCode.PERMISSION_DENIED]: {
    title: 'Permission denied',
    message: 'Your role in this project does not allow this action. Ask a project owner or admin.',
  },
  [RPCStatusCode.RESOURCE_EXHAUSTED]: {
    title: 'Limit reached',
    message: 'A limit on the server was reached. Wait a moment and try again.',
  },
  [RPCStatusCode.FAILED_PRECONDITION]: {
    title: 'Action not allowed right now',
    message: 'The item is not in a state that allows this action. Reload the page and try again.',
  },
  [RPCStatusCode.ABORTED]: {
    title: 'Request conflicted',
    message: 'Another change happened at the same time. Try again.',
  },
  [RPCStatusCode.UNIMPLEMENTED]: {
    title: 'Not supported',
    message: 'This Yorkie server does not support this action. Check that the server is up to date.',
  },
  [RPCStatusCode.UNAVAILABLE]: {
    title: "Can't reach the server",
    message: 'The Yorkie server is not responding. Check your connection and reload the page.',
    action: 'reload',
  },
  [RPCStatusCode.UNAUTHENTICATED]: {
    title: 'Session expired',
    message: 'Your session has ended. Sign in again to continue.',
  },
};

// Actions on another member, where ErrMemberNotFound means that member, not the user.
const MEMBER_TARGET_ACTIONS = new Set(['members/removeMember', 'members/updateMemberRole']);

const UNEXPECTED: ErrorCopy = {
  title: 'Something went wrong',
  message: 'The request failed unexpectedly. Try again, and include the details below if you report it.',
  action: null,
};

/**
 * `describeError` turns a failed request into copy for people: a title naming what failed,
 * one sentence with the reason and the way out, and an optional recovery action.
 * The raw server message stays out of this copy; callers show it as a detail.
 */
export function describeError({ statusCode, errorMessage, errorCode, actionType }: ErrorInput): ErrorCopy {
  const actionTitle = actionType ? ACTION_TITLES[actionType] : undefined;

  // Known server errors whose status code alone does not say enough. Removing a member or
  // changing a role fails with the same code when that member is already gone, which is not
  // about the user's own access.
  if (errorCode === 'ErrMemberNotFound' && !MEMBER_TARGET_ACTIONS.has(actionType ?? '')) {
    return {
      title: 'No access to this project',
      message: 'You are not a member of this project. Ask a project owner to invite you.',
      action: null,
    };
  }
  if (errorCode === 'ErrDocumentAttached') {
    return {
      title: actionTitle || 'Document is in use',
      message: 'A client still has this document attached. Try again after every client detaches it.',
      action: null,
    };
  }
  if (/schema \S+ is being used/.test(errorMessage)) {
    return {
      title: actionTitle || 'Schema version is in use',
      message: 'At least one document uses this schema version, so it cannot be deleted.',
      action: null,
    };
  }

  const codeCopy = statusCode !== null ? CODE_COPY[statusCode as RPCStatusCode] : undefined;
  if (!codeCopy) {
    return { ...UNEXPECTED, title: actionTitle || UNEXPECTED.title };
  }
  return {
    title: actionTitle || codeCopy.title,
    message: codeCopy.message,
    action: codeCopy.action || null,
  };
}
