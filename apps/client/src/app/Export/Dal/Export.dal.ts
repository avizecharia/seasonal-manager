import { BusinessBackup } from '@seasonal-manager/shared-types';
import { getJson } from '@seasonal-manager/client-utils';

export const getBackup = () => getJson<BusinessBackup>('/api/export');
