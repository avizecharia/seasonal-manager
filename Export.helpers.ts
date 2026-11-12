import { BusinessBackup, BusinessBackupData } from '@seasonal-manager/shared-types';

export const BACKUP_VERSION = 1;

export const toBackup = (tables: unknown): BusinessBackup => ({
  app: 'seasonal-manager',
  version: BACKUP_VERSION,
  exportedAt: new Date().toISOString(),
  data: JSON.parse(JSON.stringify(tables)) as BusinessBackupData,
});
