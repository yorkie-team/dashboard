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

import { ReactNode, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { getPageTitle } from 'utils/pageTitle';

import { Header } from './Header';
import { Footer } from './Footer';
import { ErrorModal } from 'features/globalError/ErrorModal';
import { SkipLink } from 'components/SkipLink/SkipLink';

export function PageTemplate({
  className = '',
  headerClassName = '',
  contentClassName = '',
  children,
}: {
  className?: string;
  headerClassName?: string;
  contentClassName?: string;
  children: ReactNode;
}) {
  const { pathname } = useLocation();
  useEffect(() => {
    document.title = `${getPageTitle(pathname)} · Yorkie`;
  }, [pathname]);

  return (
    <div className={`wrap ${className}`}>
      <SkipLink />
      <Header className={headerClassName} />
      <main className="container" id="main_content">
        <div className={contentClassName ? `content ${contentClassName}` : 'content'}>{children}</div>
        <ErrorModal />
      </main>
      <Footer />
    </div>
  );
}
