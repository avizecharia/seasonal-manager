import { getBackup } from '../../Services/Export/Export.dal';

export const backupFileName = (d: Date) => `seasonal-manager-backup-${d.toISOString().slice(0, 10)}.json`;

export async function downloadBackup(): Promise<void> {
  const backup = await getBackup();
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = backupFileName(new Date());
  a.click();
  URL.revokeObjectURL(a.href);
}
