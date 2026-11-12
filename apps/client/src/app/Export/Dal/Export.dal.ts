import { BusinessBackup } from '@seasonal-manager/shared-types';
import { getJson } from '../../Shared/Dal/Http';

export const getBackup = () => getJson<BusinessBackup>('/api/export');
