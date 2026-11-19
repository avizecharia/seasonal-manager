import { ComboBox, useAsync } from '@seasonal-manager/client-utils';
import { fetchSeasons } from '../../Services/Season/Season.servise';
export function PaymentSeasonPicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const seasons = useAsync(fetchSeasons, []);
  if (seasons.error) return <div role="alert">שגיאה בטעינת העונות. יש לסגור ולפתוח שוב.</div>;
  return <><ComboBox label="העונה שעבורה משלמים" placeholder="בחר עונה, גם מעונות קודמות" items={seasons.data ?? []} selectedKey={value} getKey={(s) => s.id} getLabel={(s) => `${s.name} (${s.year})`} onSelect={(s) => onChange(String(s.id))} onClear={() => onChange('')} /><p className="line-help">שיוך התשלום לעונה נפרד מתאריך התשלום.</p></>;
}
