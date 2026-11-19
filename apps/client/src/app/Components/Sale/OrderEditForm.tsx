import { OrderEditData, Season } from '@seasonal-manager/shared-types';
import { getJson, useReloadable } from '@seasonal-manager/client-utils';
import { SaleForm } from './SaleForm';
export function OrderEditForm({ id, season, onSaved }: { id: number; season: Season; onSaved: () => void }) {
  const { data, error, reload } = useReloadable(() => getJson<OrderEditData>(`/api/sales/${id}/edit`), [id]);
  if (error) return <div className="status error" role="alert">שגיאה בטעינת ההזמנה <button type="button" className="secondary" onClick={reload}>נסה שוב</button></div>;
  if (!data) return <div role="status">טוען הזמנה...</div>;
  return <SaleForm season={season} edit={{ id, data }} onSaved={onSaved} />;
}
