import { ComboBox, useAsync } from '@seasonal-manager/client-utils';
import { fetchSeasons } from '../../Services/Season/Season.servise';
export function TransactionSeasonField({ value, onChange }: { value: number; onChange: (id: number) => void }) {
  const { data, error } = useAsync(fetchSeasons, []);
  if (error) return <p role="alert">שגיאה בטעינת העונות</p>;
  return <ComboBox label="עונת העסקה" items={data ?? []} selectedKey={String(value)} getKey={(s) => s.id} getLabel={(s) => `${s.name} (${s.year})`} onSelect={(s) => onChange(s.id)} />;
}
