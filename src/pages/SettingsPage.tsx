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

import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageTemplate } from './PageTemplate';
import { Button, Icon, Navigator } from 'components';
import { Preferences } from 'features/users/Preferences';
import { DangerZone } from 'features/users/DangerZone';
import { Account } from 'features/users/Account';

export function SettingsPage() {
  const navigate = useNavigate();
  // Go back to the previous page of the app. Opened in a new tab or from a
  // link, there is none, and going back would leave the app.
  const handleCloseBtn = useCallback(() => {
    const historyIndex = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (historyIndex > 0) {
      navigate(-1);
      return;
    }
    navigate('/projects');
  }, [navigate]);

  return (
    <PageTemplate className="setting_account_page">
      <h2 className="page_title">
        <span className="text">Account Settings</span>
      </h2>
      <div className="setting_group">
        <Navigator
          navList={[
            { name: 'Account', id: 'account' },
            { name: 'Preferences', id: 'preferences' },
            { name: 'Danger zone', id: 'danger' },
          ]}
        />
        <div className="box_right">
          <Account />
          <Preferences />
          <DangerZone />
        </div>
      </div>
      <Button
        icon={<Icon type="close" />}
        className="btn_close setting_account_close"
        onClick={handleCloseBtn}
        blindText
      >
        Go back
      </Button>
    </PageTemplate>
  );
}
