import { Season } from '@seasonal-manager/shared-types';
import { usePurchases } from '../Control/GoodsReceipt.controll';
import { PurchaseTable } from './PurchaseTable';
import { PurchaseList } from '../../Purchase/View/PurchaseList';

export function PurchasesPage({ season }: { season: Season }) {
  const { data: receipts, error } = usePurchases(season.id);
  return (
    <section>
      <h2>רכישות - {season.name}</h2>
      <PurchaseList season={season} />
      <h3>קבלות סחורה</h3>
      {error && <div className="status error">שגיאה בטעינת הקבלות</div>}
      {!error && receipts === null && <div className="status">טוען...</div>}
      {receipts && <PurchaseTable purchases={receipts} />}
    </section>
  );
}
