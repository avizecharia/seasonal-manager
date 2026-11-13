import { getSummary, getSummaryBreakdown } from '../Dal/Summary.dal';

export const fetchSummary = (seasonId: number) => getSummary(seasonId);

export const fetchSummaryBreakdown = (seasonId: number) => getSummaryBreakdown(seasonId);
