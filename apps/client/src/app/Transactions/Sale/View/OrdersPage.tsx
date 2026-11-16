import { useState } from 'react';
import { DeletePreview, Season, SaleGroupRow, SaleMode } from '@seasonal-manager/shared-types';
import { ConfirmDialog, EntityCreateFlow, Filterable, FilterField, optionsFromRows, useAction } from '@seasonal-manager/client-utils';
import { useOrders } from '../Control/Sale.controll';
import { ORDER_STATUS_LABELS, OrderGroupStatus, orderGroupStatus } from '../Helpers/Sale.helpers';
import { ORDER_DOC_PATH } from '../Route/Sale.route';
import { OrderTable } from './OrderTable';
import { SaleForm } from './SaleForm';

const orderFilters: FilterField<SaleGroupRow>[] = [
  { kind: 'select', key: 'customer', label: 'לקוח', allLabel: 'כל הלקוחות', options: optionsFromRows<SaleGroupRow>((o) => o.customerName), value: (o) => o.customerName },
  {
    kind: 'select', key: 'status', label: 'סטטוס', allLabel: 'הכל',
    options: (Object.keys(ORDER_STATUS_LABELS) as OrderGroupStatus[]).map((value) => ({ value, label: ORDER_STATUS_LABELS[value] })),
    value: orderGroupStatus,
  },
  { kind: 'date', key: 'createdAt', label: 'תאריך', date: (o) => o.createdAt.slice(0, 10) },
];

const cancelPreview: DeletePreview = { action: 'delete', info: ['ההזמנה תישמר כמבוטלת והקרטונים יחזרו למלאי. החוב בגינה יבוטל.', 'תשלומים שרשמת ללקוח לא ישתנו.'] };

const cancelCompletedPreview: DeletePreview = {
  action: 'delete',
  info: [
    'המכירה סומנה כבוצעה. הביטול מתאים רק אם הסחורה לא נמסרה בפועל.',
    'הקרטונים יחזרו למלאי והיתרה של הלקוח תקטן בסכום ההזמנה.',
    'המכירה תישמר בהיסטוריה כמבוטלת, ללא השפעה על החוב והמלאי.',
    'תשלומים שרשמת ללקוח לא ישתנו.',
  ],
};

export function OrdersPage({ season }: { season: Season }) {
  const { orders, error, reload, markPickedUp, activate, cancel } = useOrders(season.id);
  const [toCancel, setToCancel] = useState<SaleGroupRow | null>(null);
  const { run, pending } = useAction();
  const confirmCancel = async () => {
    if (!toCancel) return;
    const done = await run(async () => { await cancel(toCancel.id); return true; }, 'ההזמנה בוטלה');
    if (done) setToCancel(null);
  };
  return (
    <section className="stack">
      <EntityCreateFlow
        heading={`הזמנות - ${season.name}`}
        addLabel="+ יצירת הזמנה"
        modalTitle="יצירת הזמנה"
        savedNotice="נשמר בהצלחה"
        onCreated={reload}
        renderForm={(onCreated) => <SaleForm season={season} onSaved={() => onCreated()} />}
      />
      {error && <div className="status error">שגיאה בטעינת ההזמנות. הנתונים לא נמחקו - נסה לרענן.</div>}
      {!error && orders === null && <div className="status">טוען...</div>}
      {orders && (
        <Filterable rows={orders} fields={orderFilters}>
          {(rows) => (
            <OrderTable
              season={season}
              orders={rows}
              onPickedUp={markPickedUp}
              onActivate={activate}
              onCancelRequest={setToCancel}
              docHref={(o) => ORDER_DOC_PATH(season.id, o.groupId)}
              onChanged={reload}
            />
          )}
        </Filterable>
      )}
      {toCancel && (
        <ConfirmDialog entityName={`הזמנה של ${toCancel.customerName}`} title={`ביטול הזמנה - ${toCancel.customerName}`} confirmLabel="אישור ביטול" preview={toCancel.mode === SaleMode.PreOrder ? cancelPreview : cancelCompletedPreview} busy={pending} error="" onCancel={() => setToCancel(null)} onConfirm={confirmCancel} />
      )}
    </section>
  );
                             }
