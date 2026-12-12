import { ProjectStats, DATE_RANGE_OPTIONS } from 'api/types';
import { UsageChart } from './UsageChart';

interface ActiveUserChartProps {
  stats: ProjectStats | null;
  range: keyof typeof DATE_RANGE_OPTIONS;
}

export function ActiveUserChart({ stats, range }: ActiveUserChartProps) {
  return (
    <UsageChart
      title="Active users"
      details="Unique users with activity in the period"
      count={stats?.activeUsersCount}
      data={stats?.activeUsers || []}
      range={range}
      dataKey="users"
    />
  );
}
