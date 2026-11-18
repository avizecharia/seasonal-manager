import { useState } from 'react';
import { Season } from '@seasonal-manager/shared-types';
import { Modal, formatMoney } from '@seasonal-manager/client-utils';
import { useSummary, useSummaryBreakdown } from '../../Hooks/Summary/Summary.controll';
import { breakdownView, summaryItems } from '../../Helpers/Summary/Summary.helpers';

export function SummaryPage({ season }: { season: Season }) {
  const { data, error } = useSummary(season.id);
  const breakdown = useSummaryBreakdown(season.id);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const items = data ? [...summaryItems(data),
    { key: 'paymentsReceived', label: 'תשלומים שהתקבלו', amount: data.paymentsReceived ?? 0, sign: 'info' },
    { key: 'paymentsDelivered', label: 'תשלומים שנמסרו', amount: data.paymentsDelivered ?? 0, sign: 'info' },
  ] : [];
  const legacy = data?.unassignedPayments;
  const open = items.find((item) => item.key === openKey);
  const view = data && open && breakdown.data ? breakdownView(open.key, data, breakdown.data) : null;
  return (
    <section>
      <h2>סיכום עונה - {season.name}</h2>
      {error && <div className="status error">שגיאה בטעינת הסיכום</div>}
      {!error && data === null && <div className="status">טוען...</div>}
      {data && <p className="help-text">תשלומי העונה כוללים צ'קים עתידיים מיד, לפני פירעון. הם מוצגים בנפרד מהרווח ואינם מעידים על כסף שכבר עבר בבנק. צ'ק דחוי עשוי עדיין להופיע כממתין בפירוט חשבון הלקוח.</p>}
      {legacy && legacy.receivedCount + legacy.deliveredCount > 0 && (
        <aside className="alert" role="note" aria-label="תשלומים ללא שיוך לעונה">
          <strong>תשלומים ללא שיוך לעונה אינם נכללים בסכומי העונה הזו.</strong>
          <div>התקבלו מלקוחות: {legacy.receivedCount} תשלומים, {formatMoney(legacy.receivedAmount)}.</div>
          <div>נמסרו לספקים: {legacy.deliveredCount} תשלומים, {formatMoney(legacy.deliveredAmount)}.</div>
          <div>כולל צ'קים עתידיים, ללא שיוך אוטומטי. אפשר לראות את הרשומות במסך <a href="/payments">תשלומים</a>.</div>
        </aside>
      )}
      {data && (
        <div className="summary-grid">
          {items.map((item) => (
            <button
              type="button"
              key={item.key}
              aria-haspopup="dialog"
              className={`summary-card ${item.sign}${item.sign === 'total' && item.amount < 0 ? ' negative' : ''}`}
              onClick={() => setOpenKey(item.key)}
            >
              <div className="summary-label">{item.label}</div>
              <div className="summary-amount">{formatMoney(item.amount)}</div>
              <div className="summary-hint">לחץ לפירוט</div>
            </button>
          ))}
        </div>
      )}
      {open && (
        <Modal title={open.label} onClose={() => setOpenKey(null)}>
          {breakdown.error && <div className="status error">שגיאה בטעינת הפירוט</div>}
          {!breakdown.error && !view && <div className="status">טוען...</div>}
          {view && (
            <div className="breakdown">
              <p className="help-text">{view.intro}</p>
              {view.rows.length === 0 ? (
                <div className="status">{view.emptyText}</div>
              ) : (
                <ul className="breakdown-list">
                  {view.rows.map((row) => (
                    <li key={row.id}>
                      <div><strong>{row.title}</strong><div className="help-text">{row.detail}</div></div>
                      <span className="breakdown-amount">{formatMoney(row.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="breakdown-total"><span>סה"כ</span><span>{formatMoney(open.amount)}</span></div>
            </div>
          )}
        </Modal>
      )}
    </section>
  );
                  }
