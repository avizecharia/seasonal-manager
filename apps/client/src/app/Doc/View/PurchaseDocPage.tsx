import { useParams } from 'react-router-dom';
import { GoodsType, Season } from '@seasonal-manager/shared-types';
import { useAsync } from '../../Shared/Helpers/UseAsync';
import { fetchPurchaseRecords } from '../../Purchase/Service/Purchase.servise';
import { fetchPurchases } from '../../GoodsReceipt/Service/GoodsReceipt.servise';
import { formatDate } from '../../Shared/Helpers/Date.helpers';
import { formatMoney } from '../../Shared/Helpers/Money.helpers';
import { ReceiptDocument } from './ReceiptDocument';

export function PurchaseDocPage({ season }: { season: Season }) {
  const { purchaseId } = useParams();
  const { data, error } = useAsync(
    () => Promise.all([fetchPurchaseRecords(season.id), fetchPurchases(season.id)]),
    [season.id],
  );

  if (error) return <div className="status error">שגיאה בטעינת הרכישה</div>;
  if (!data) return <div className="status">טוען...</div>;

  const [purchases, receipts] = data;
  const purchase = purchases.find((p) => String(p.id) === purchaseId);
  if (!purchase) return <div className="status error">הרכישה לא נמצאה</div>;
  const own = receipts.filter((r) => r.purchaseId === purchase.id);

  return (
    <ReceiptDocument
      title={`קבלת סחורה - רכישה מס' ${purchase.id}`}
      subtitle={season.name}
      meta={[
        ['ספק', purchase.supplierName],
        ['סוג', purchase.type === GoodsType.Regular ? 'קנייה רגילה' : `קונסיגנציה (${purchase.consignmentPercent}%)`],
        ['תאריך קבלה', own.length ? formatDate(own[0].receivedAt) : '-'],
      ]}
      total={own.length && own[0].cost !== null ? ['עלות כוללת', formatMoney(own[0].cost)] : undefined}
    >
      {own.length === 0 ? (
        <p className="status">לרכישה הזו אין קבלת סחורה</p>
      ) : (
        <table className="table">
          <thead>
            <tr><th>מוצר</th><th>קרטונים</th><th>יחידות</th></tr>
          </thead>
          <tbody>
            {own.flatMap((r) => r.items.map((item, i) => (
              <tr key={`${r.id}-${i}`}>
                <td>{[item.productName, item.gradeLabel].filter(Boolean).join(' ')}</td>
                <td>{item.boxCount}</td>
                <td>{item.itemCount}</td>
              </tr>
            )))}
          </tbody>
        </table>
      )}
    </ReceiptDocument>
  );
}
