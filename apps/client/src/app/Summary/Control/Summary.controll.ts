import { useAsync } from '../../Shared/Helpers/UseAsync';
import { fetchSummary } from '../Service/Summary.servise';

export const useSummary = (seasonId: number) => useAsync(() => fetchSummary(seasonId), [seasonId]);
