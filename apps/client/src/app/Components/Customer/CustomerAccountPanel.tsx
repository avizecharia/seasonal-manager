import { useEffect, useRef } from 'react';
import { Season } from '@seasonal-manager/shared-types';
import { formatMoney } from '@seasonal-manager/client-utils';
import { useCustomerAccount } from '../../Hooks/Customer/Customer.controll';

/** Customer standing in the details popup: overall account (paid / owed / credit) and the selected season's order status. */
export function CustomerAccountPanel({ customerId, season, onGone }: { customerId: number; season: Season; onGone?: () => void }) {
  const { data: account, error, gone, reload } = useCustomerAccount(customerId, season.id);
  // Report a 404 once per failure so the parent can verify the record is really gone; the retry stays available meanwhile.
  const reported = useRef(false);
  useEffect(() => {
    if (!gone) { reported.current = false; return; }
    if (!reported.current) { reported.current = true; onGone?.(); }
  }, [gone, onGone]);
  if (error || gone) {
    return (
      <div className="status error" role="alert">
        שגיאה בטעינת מצב החשבון <button type="button" className="secondary" onClick={reload}>נסה שוב</button>
      </div>
    );
  }
  if (!account) return <div className="status">טוען מצב חשבון...</div>;
  const standing = account.balance > 0
    ? { label: 'חוב הלקוח', value: formatMoney(account.balance) }
    : account.balance < 0
      ? { label: 'יתרת זכות ללקוח', value: formatMoney(-account.balance) }
      : { label: 'מצב החשבון', value: 'מאוזן' };
  return (
    <>
      <h4>מצב החשבון (כל העונות)</h4>
      <div className="row"><span>סך הזמנות</span><span>{formatMoney(account.ordersTotal)}</span></div>
      <div className="row"><span>שולם</span><span>{formatMoney(account.paid)}</span></div>
      {account.pendingChecks > 0 && <div className="row"><span>צ'קים שטרם נפרעו</span><span>{formatMoney(account.pendingChecks)}</span></div>}
      <div className="row"><strong>{standing.label}</strong><strong>{standing.value}</strong></div>
      <div className="summary-hint">כולל הזמנות פעילות שעוד לא נמסרו.</div>
      <h4>{`הזמנות העונה - ${season.name}`}</h4>
      <div className="row"><span>ממתינות למסירה</span><span>{formatMoney(account.season.waitingDeliveryTotal)}</span></div>
      <div className="row"><span>נמסרו</span><span>{formatMoney(account.season.deliveredTotal)}</span></div>
      <div className="row"><span>סך הזמנות העונה</span><span>{formatMoney(account.season.total)}</span></div>
    </>
  );
}
