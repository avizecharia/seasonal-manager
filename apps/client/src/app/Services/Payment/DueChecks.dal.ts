import { DueCheck } from '@seasonal-manager/shared-types';
import { getJson } from '@seasonal-manager/client-utils';

export const getDueChecks = () => getJson<DueCheck[]>('/api/payments/due-checks');

