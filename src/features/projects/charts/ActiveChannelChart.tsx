import { ProjectStats, DATE_RANGE_OPTIONS } from 'api/types';
import { UsageChart } from './UsageChart';

interface ChannelChartProps {
  stats: ProjectStats | null;
  range: keyof typeof DATE_RANGE_OPTIONS;
}

export function ActiveChannelChart({ stats, range }: ChannelChartProps) {
  return (
    <UsageChart
      title="Active channels"
      details="Unique channels with activity in the period"
      count={stats?.activeChannelsCount}
      data={stats?.activeChannels || []}
      range={range}
      dataKey="channels"
    />
  );
}
