import { useParams } from 'react-router-dom';
import { GoodsType, PurchaseLineStatus, Season } from '@seasonal-manager/shared-types';
import { useAsync } from '@seasonal-manager/client-utils';
import { fetchPurchaseRecords } from '../../Purchase/Service/Purchase.servise';
import { formatDate } from '@seasonal-manager/client-utils';
import { formatMoney } from '@seasonal-manager/client-utils';
import { ReceiptDocument } from './ReceiptDocument';

export function PurchaseDocPage({ season }: { season: Season }) {
  const { purchaseId } = useParams();
  const { data, error } = useAsync(() => fetchPurchaseRecords(season.id), [season.id]);

  if (error) return <div className="status error">שגיאה בטעינת הרכישה</div>;
  if (!data) return <div className="status">טוען...</div>;

  const purchase = data.find((p) => String(p.id) === purchaseId);
  if (!purchase) return <div className="status error">הרכישה לא נמצאה</div>;

  const arrived = purchase.lines.filter((l) => l.status === PurchaseLineStatus.Arrived);
  const receivedAt = arrived.map((l) => l.arrivedAt).filter(Boolean).sort().pop() ?? null;
  const regular = purchase.type === GoodsType.Regular;
  const totalUnits = arrived.reduce((sum, l) => sum + l.arrivedBoxCount * l.itemsPerBox, 0);

  return (
    <ReceiptDocument
      title={`קבלת סחורה - רכישה מס' ${purchase.id}`}
      subtitle={season.name}
      meta={[
        ['ספק', purchase.supplierName],
        ['סוג', regular ? 'קנייה רגילה' : `קונסיגנציה (${purchase.consignmentPercent}%)`],
        ['תאריך קבלה', receivedAt ? formatDate(receivedAt) : '-'],
      ]}
      total={regular && arrived.length ? ['עלות כוללת', formatMoney(totalUnits * (purchase.unitCost ?? 0))] : undefined}
    >
      {arrived.length === 0 ? (
        <p className="status">לרכישה הזו לא הגיעה סחורה</p>
      ) : (
        <table className="table">
          <thead>
            <tr><th>מוצר</th><th>קרטונים</th><th>יחידות</th></tr>
          </thead>
          <tbody>
            {arrived.map((l) => (
              <tr key={l.id}>
                <td>{[l.productName, l.gradeLabel].filter(Boolean).join(' ')}</td>
                <td>{l.arrivedBoxCount}</td>
                <td>{l.arrivedBoxCount * l.itemsPerBox}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </ReceiptDocument>
  );
}
