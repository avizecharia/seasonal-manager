import { SeasonSummary, SummaryBreakdown } from '@seasonal-manager/shared-types';
import { getJson } from '@seasonal-manager/client-utils';

export const getSummary = (seasonId: number) => getJson<SeasonSummary>(`/api/summary?seasonId=${seasonId}`);

export const getSummaryBreakdown = (seasonId: number) => getJson<SummaryBreakdown>(`/api/summary/breakdown?seasonId=${seasonId}`);
