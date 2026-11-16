import { useParams } from 'react-router-dom';
import { OrderStatus, Season } from '@seasonal-manager/shared-types';
import { useAsync } from '@seasonal-manager/client-utils';
import { fetchSales } from '../../Transactions/Sale/Service/Sale.servise';
import { formatDate } from '@seasonal-manager/client-utils';
import { formatMoney } from '@seasonal-manager/client-utils';
import { ReceiptDocument } from './ReceiptDocument';

export function OrderDocPage({ season }: { season: Season }) {
  const { groupId } = useParams();
  const { data: sales, error } = useAsync(() => fetchSales(season.id), [season.id]);

  if (error) return <div className="status error">שגיאה בטעינת ההזמנה</div>;
  if (!sales) return <div className="status">טוען...</div>;

  const lines = sales.filter((s) => s.groupId === groupId);
  if (lines.length === 0) return <div className="status error">ההזמנה לא נמצאה</div>;
  if (lines.some((line) => line.status === OrderStatus.Cancelled)) return <div className="status error">ההזמנה מבוטלת. לא ניתן להפיק קבלה.</div>;
  const total = lines.reduce((sum, l) => sum + l.lineTotal, 0);

  return (
    <ReceiptDocument
      title="קבלה - הזמנה"
      subtitle={season.name}
      meta={[
        ['לקוח', lines[0].customerName],
        ['תאריך הזמנה', formatDate(lines[0].createdAt)],
      ]}
      total={['סה"כ לתשלום', formatMoney(total)]}
    >
      <table className="table">
        <thead>
          <tr><th>מוצר</th><th>יחידות</th><th>מחיר ליחידה</th><th>סה"כ</th></tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.id}>
              <td>{[l.productName, l.gradeLabel].filter(Boolean).join(' ')}</td>
              <td>{l.quantity}</td>
              <td>{formatMoney(l.unitPrice)}</td>
              <td>{formatMoney(l.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ReceiptDocument>
  );
}
