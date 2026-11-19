import { backupFileName } from './Export.helpers';

describe('backupFileName', () => {
  it('שם הקובץ כולל את התאריך וסיומת json', () => {
    expect(backupFileName(new Date('2026-11-12T10:00:00Z'))).toBe('seasonal-manager-backup-2026-11-12.json');
  });
});
