import { Chart } from 'components';
import { formatNumber } from 'utils';
import { DATE_RANGE_OPTIONS } from 'api/types';
import { buildChartData, formatDay, formatDayWithYear } from './chartData';

interface UsageChartProps {
  title: string;
  // details defines the metric in one line, so that similar names such as
  // "Documents" and "Active documents" can be told apart.
  details: string;
  // count is the total for the period, or undefined while it is unknown.
  count: number | undefined;
  data: Array<{ timestamp: number; value: number }>;
  range: keyof typeof DATE_RANGE_OPTIONS;
  dataKey: string;
}

export function UsageChart({ title, details, count, data, range, dataKey }: UsageChartProps) {
  const isUnknown = count === undefined;

  return (
    <div className="chart_box">
      <div className="usage">
        <div className="usage_list">
          <div className="usage_item link_type big_type">
            <span className="title_box">
              <span className="title">{title}</span>
            </span>
            <p className="chart_desc">{details}</p>
            <dl className="info">
              <dt className="blind">{`${title}, total for ${DATE_RANGE_OPTIONS[range].toLowerCase()}`}</dt>
              <dd className="info_text">{formatNumber(count)}</dd>
            </dl>
          </div>
        </div>
      </div>
      <div className="chart">
        {isUnknown ? (
          <div className="chart_placeholder" aria-hidden="true" />
        ) : (
          <Chart
            data={buildChartData(data, range, dataKey)}
            xKey="timestamp"
            dataKey={dataKey}
            tickFormatter={formatDay}
            labelFormatter={formatDayWithYear}
          />
        )}
      </div>
    </div>
  );
}
