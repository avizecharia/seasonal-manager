import { useAsync } from '@seasonal-manager/client-utils';
import { fetchSummary, fetchSummaryBreakdown } from '../../Services/Summary/Summary.servise';
import { useBusinessDataRefresh } from '../../Helpers/Shared/BusinessData.helpers';

/**
 * Summary queries aggregate sales with status != 'draft' server-side, so only an ACTIVE
 * order commit changes them; draft commits are skipped, status-less events apply.
 */
export const useSummary = (seasonId: number) => {
  const state = useAsync(() => fetchSummary(seasonId), [seasonId]);
  useBusinessDataRefresh('order', state.reload, seasonId, ['active']);
  return state;
};

export const useSummaryBreakdown = (seasonId: number) => {
  const state = useAsync(() => fetchSummaryBreakdown(seasonId), [seasonId]);
  useBusinessDataRefresh('order', state.reload, seasonId, ['active']);
  return state;
};
