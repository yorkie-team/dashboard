import { ProjectStats, DATE_RANGE_OPTIONS } from 'api/types';
import { UsageChart } from './UsageChart';

interface PeakSessionChartProps {
  stats: ProjectStats | null;
  range: keyof typeof DATE_RANGE_OPTIONS;
}

export function PeakSessionChart({ stats, range }: PeakSessionChartProps) {
  return (
    <UsageChart
      title="Peak sessions per channel"
      details="Most sessions seen in a single channel in the period"
      count={stats?.peakSessionsPerChannelCount}
      data={stats?.peakSessionsPerChannel || []}
      range={range}
      dataKey="sessions"
    />
  );
}
