import { SeasonSummary } from '@seasonal-manager/shared-types';
import { getJson } from '@seasonal-manager/client-utils';

export const getSummary = (seasonId: number) => getJson<SeasonSummary>(`/api/summary?seasonId=${seasonId}`);

