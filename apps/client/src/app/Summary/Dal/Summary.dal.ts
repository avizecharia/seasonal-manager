import { SeasonSummary } from '@seasonal-manager/shared-types';
import { getJson } from '../../Shared/Dal/Http';

export const getSummary = (seasonId: number) => getJson<SeasonSummary>(`/api/summary?seasonId=${seasonId}`);
