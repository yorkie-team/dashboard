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

import React from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { formatNumber } from 'utils';

export function Chart({
  data,
  xKey,
  dataKey,
  tickFormatter,
  labelFormatter,
}: {
  data: any[];
  xKey: string;
  dataKey: string;
  tickFormatter?: (value: any) => string;
  labelFormatter?: (value: any) => string;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart
        width={500}
        height={300}
        data={data}
        margin={{
          top: 5,
          left: 0,
          right: 25,
        }}
      >
        <CartesianGrid strokeDasharray="3 3" stroke="var(--gray-400)" strokeOpacity={0.5} />
        <XAxis
          dataKey={xKey}
          tickSize={0}
          tickMargin={10}
          tickFormatter={tickFormatter}
          tick={{ fill: 'var(--gray-700)' }}
          stroke="var(--gray-400)"
        />
        <YAxis
          allowDecimals={false}
          // A series of zeros would otherwise collapse onto the axis with no
          // scale, so keep at least 0-1 visible.
          domain={[0, (dataMax: number) => Math.max(dataMax, 1)]}
          tickCount={3}
          tickSize={0}
          tickMargin={8}
          width={48}
          tickFormatter={(value: number) => formatNumber(value)}
          tick={{ fill: 'var(--gray-700)' }}
          stroke="var(--gray-400)"
        />
        <Tooltip
          contentStyle={{ backgroundColor: 'var(--gray-000)', borderColor: 'var(--gray-400)' }}
          labelStyle={{ color: 'var(--gray-900)' }}
          formatter={(value) => formatNumber(value as number)}
          labelFormatter={labelFormatter}
        />
        <Line
          type="monotone"
          dataKey={dataKey}
          stroke="var(--orange-0)"
          dot={{ r: 3 }}
          activeDot={{ stroke: 'none', r: 3 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
