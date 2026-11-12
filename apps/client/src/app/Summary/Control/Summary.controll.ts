import { useAsync } from '@seasonal-manager/client-utils';
import { fetchSummary } from '../Service/Summary.servise';

export const useSummary = (seasonId: number) => useAsync(() => fetchSummary(seasonId), [seasonId]);

