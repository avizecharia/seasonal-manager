import { useState } from 'react';
import { Link } from 'react-router-dom';
import { GoodsType, PURCHASE_STATUS_LABELS, PurchaseStatus, Season } from '@seasonal-manager/shared-types';
import { PURCHASE_DOC_PATH } from '../../GoodsReceipt/Route/GoodsReceipt.route';
import { usePurchases } from '../Control/Purchase.controll';
import { PurchaseForm } from './PurchaseForm';

export function PurchaseList({ season }: { season: Season }) {
  const { purchases, error, reload, act } = usePurchases(season.id);
  const [actionError, setActionError] = useState('');

  const run = (id: number, action: 'activate') =>
    act(id, action).catch((e) => setActionError((e as Error).message || 'שגיאה בפעולה'));

  if (error) return <div className="status error">שגיאה בטעינת הרכישות</div>;
  if (purchases === null) return <div className="status">טוען...</div>;

  return (
    <section>
      <h3>רכישות</h3>
      <PurchaseForm season={season} onCreated={() => { setActionError(''); reload(); }} />
      {actionError && <div className="status error">{actionError}</div>}
      {purchases.length === 0 ? (
        <p className="status">עוד אין רכישות בעונה הזו</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>ספק</th>
              <th>סוג</th>
              <th>עלות / אחוז</th>
              <th>קבלות</th>
              <th>סטטוס</th>
              <th>פעולות</th>
            </tr>
          </thead>
          <tbody>
            {purchases.map((p) => (
              <tr key={p.id}>
                <td>{p.supplierName}</td>
                <td>{p.type === GoodsType.Regular ? 'קנייה רגילה' : 'קונסיגנציה'}</td>
                <td>
                  {p.type === GoodsType.Consignment
                    ? `${p.consignmentPercent}%`
                    : p.unitCost !== null && p.unitCost !== undefined
                      ? `₪${p.unitCost}`
                      : '-'}
                </td>
                <td>{p.receiptCount}</td>
                <td><span className="badge">{PURCHASE_STATUS_LABELS[p.status]}</span></td>
                <td>
                  {p.status === PurchaseStatus.Draft && (
                    <button type="button" className="secondary" onClick={() => run(p.id, 'activate')}>הפעל</button>
                  )}
                  {p.status === PurchaseStatus.Active && <span className="muted">ממתינה לקבלה</span>}
                  {p.status === PurchaseStatus.Fulfilled && (
                    <Link className="secondary" to={PURCHASE_DOC_PATH(season.id, p.id)}>הפק קבלה</Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
