import { getSummary } from '../Dal/Summary.dal';

export const fetchSummary = (seasonId: number) => getSummary(seasonId);
