import { DueCheck } from '@seasonal-manager/shared-types';
import { getJson } from '../../Shared/Dal/Http';

export const getDueChecks = () => getJson<DueCheck[]>('/api/payments/due-checks');
