import { Season } from '@seasonal-manager/shared-types';
import { usePurchases } from '../Control/GoodsReceipt.controll';
import { PurchaseTable } from './PurchaseTable';

export function PurchasesPage({ season }: { season: Season }) {
  const { data: purchases, error } = usePurchases(season.id);
  return (
    <section>
      <h2>רכישות - {season.name}</h2>
      {error && <div className="status error">שגיאה בטעינת הרכישות</div>}
      {!error && purchases === null && <div className="status">טוען...</div>}
      {purchases && <PurchaseTable purchases={purchases} />}
    </section>
  );
}
