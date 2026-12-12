import { ProjectStats, DATE_RANGE_OPTIONS } from 'api/types';
import { UsageChart } from './UsageChart';

interface DocumentChartProps {
  stats: ProjectStats | null;
  range: keyof typeof DATE_RANGE_OPTIONS;
}

export function ActiveDocumentChart({ stats, range }: DocumentChartProps) {
  return (
    <UsageChart
      title="Active documents"
      details="Unique documents with activity in the period"
      count={stats?.activeDocumentsCount}
      data={stats?.activeDocuments || []}
      range={range}
      dataKey="documents"
    />
  );
}
