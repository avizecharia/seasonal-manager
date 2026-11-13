import { useParams } from 'react-router-dom';
import { GoodsType, PurchaseLineStatus, Season } from '@seasonal-manager/shared-types';
import { useAsync } from '@seasonal-manager/client-utils';
import { fetchPurchaseRecords } from '../../Transactions/Purchase/Service/Purchase.servise';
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
  const lineUnits = (l: (typeof arrived)[number]) => l.arrivedBoxCount * l.itemsPerBox;
  const lineCost = (l: (typeof arrived)[number]) => lineUnits(l) * (l.unitCost ?? 0);
  const totalCost = arrived.reduce((sum, l) => sum + lineCost(l), 0);

  return (
    <ReceiptDocument
      title={`קבלת סחורה - רכישה מס' ${purchase.id}`}
      subtitle={season.name}
      meta={[
        ['ספק', purchase.supplierName],
        ['סוג', regular ? 'קנייה רגילה' : `קונסיגנציה (${purchase.consignmentPercent}%)`],
        ['תאריך קבלה', receivedAt ? formatDate(receivedAt) : '-'],
      ]}
      total={regular && arrived.length ? ['עלות כוללת', formatMoney(totalCost)] : undefined}
    >
      {arrived.length === 0 ? (
        <p className="status">לרכישה הזו לא הגיעה סחורה</p>
      ) : (
        <table className="table">
          <thead>
            <tr><th>מוצר</th><th>קרטונים</th><th>יחידות</th>{regular && <th>עלות יחידה</th>}{regular && <th>סה"כ</th>}</tr>
          </thead>
          <tbody>
            {arrived.map((l) => (
              <tr key={l.id}>
                <td>{[l.productName, l.gradeLabel].filter(Boolean).join(' ')}</td>
                <td>{l.arrivedBoxCount}</td>
                <td>{lineUnits(l)}</td>
                {regular && <td>{l.unitCost != null ? formatMoney(l.unitCost) : '-'}</td>}
                {regular && <td>{formatMoney(lineCost(l))}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </ReceiptDocument>
  );
}
