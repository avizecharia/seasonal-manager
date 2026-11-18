import { useAsync } from '@seasonal-manager/client-utils';
import { fetchSummary, fetchSummaryBreakdown } from '../../Services/Summary/Summary.servise';

export const useSummary = (seasonId: number) => useAsync(() => fetchSummary(seasonId), [seasonId]);

export const useSummaryBreakdown = (seasonId: number) => useAsync(() => fetchSummaryBreakdown(seasonId), [seasonId]);
