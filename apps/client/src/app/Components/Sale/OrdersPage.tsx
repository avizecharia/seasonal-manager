import { useState } from 'react';
import { DeletePreview, OrderStatus, Season, SaleGroupRow, SaleMode } from '@seasonal-manager/shared-types';
import { ConfirmDialog, EntityCreateFlow, Filterable, FilterField, optionsFromRows, showNotice, useConfirmedAction } from '@seasonal-manager/client-utils';
import { useOrders } from '../../Hooks/Sale/Sale.controll';
import { dispatchAlertsChanged } from '../../Helpers/Shared/Alerts.helpers';
import { cancelOrder, fetchOrderGroups } from '../../Services/Sale/Sale.servise';
import { ORDER_STATUS_LABELS, OrderGroupStatus, orderGroupStatus } from '../../Helpers/Sale/Sale.helpers';
import { ORDER_DOC_PATH } from '../../Shared/routes.config';
import { OrderTable } from './OrderTable';
import { SaleForm } from './SaleForm';

const orderFilters: FilterField<SaleGroupRow>[] = [
  { kind: 'select', key: 'customer', label: 'לקוח', allLabel: 'כל הלקוחות', options: optionsFromRows<SaleGroupRow>((o) => o.customerName), value: (o) => o.customerName },
  {
    kind: 'select', key: 'status', label: 'סטטוס', allLabel: 'הכל',
    options: (Object.keys(ORDER_STATUS_LABELS) as OrderGroupStatus[]).map((value) => ({ value, label: ORDER_STATUS_LABELS[value] })),
    value: orderGroupStatus,
  },
  { kind: 'date', key: 'createdAt', label: 'תאריך', date: (o) => o.createdAt },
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
  const { orders, error, refreshError, reload, update, markPickedUp, activate } = useOrders(season.id);
  const [toCancel, setToCancel] = useState<SaleGroupRow | null>(null);

  /**
   * Cancelling an order is the same safe lifecycle as deleting (useConfirmedAction): a dropped connection
   * never shows false success, and a retry first checks the order's CURRENT status - already cancelled is
   * recovered without re-sending, still active needs a fresh explicit confirmation.
   */
  const cancelAction = useConfirmedAction<DeletePreview, void>({
    preview: async () => (toCancel!.mode === SaleMode.PreOrder ? cancelPreview : cancelCompletedPreview),
    // Static preview cannot fail, so the probe reads the order's real status from the server.
    probe: () => fetchOrderGroups(season.id),
    alreadyApplied: (rows) => {
      const row = (rows as SaleGroupRow[]).find((r) => r.id === toCancel!.id);
      return !row || orderGroupStatus(row) === 'cancelled';
    },
    confirm: () => cancelOrder(toCancel!.id),
    // The confirmed cancellation is reflected locally at once - it does not depend on the background reload.
    onDone: () => {
      dispatchAlertsChanged();
      const id = toCancel!.id;
      setToCancel(null);
      update((rows) => rows?.map((r) => (r.id === id ? { ...r, status: OrderStatus.Cancelled } : r)) ?? rows);
      reload();
    },
    onNotice: showNotice,
    successNotice: () => 'ההזמנה בוטלה',
    wording: {
      uncertain: 'החיבור נותק באמצע הביטול - לא ידוע אם הוא בוצע. כשהחיבור יחזור לחצו שוב על האישור: נבדוק קודם את הסטטוס, כדי לא לבטל פעמיים.',
      stillApplies: 'ההזמנה עדיין פעילה - פרטי הביטול מוצגים. אשרו שוב כדי לבטל.',
      recovered: 'ההזמנה כבר מבוטלת - הרשימה עודכנה',
    },
  });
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
      {error && !orders && <div className="status error" role="alert">שגיאה בטעינת ההזמנות <button type="button" className="secondary" onClick={reload}>נסה שוב</button></div>}
      {refreshError && orders && <div className="notice" role="status">הרשימה לא התרעננה - מוצגים הנתונים האחרונים <button type="button" className="link" onClick={reload}>נסה שוב</button></div>}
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
        <ConfirmDialog entityName={`הזמנה של ${toCancel.customerName}`} title={`ביטול הזמנה - ${toCancel.customerName}`} confirmLabel="אישור ביטול" preview={cancelAction.freshPreview ?? (toCancel.mode === SaleMode.PreOrder ? cancelPreview : cancelCompletedPreview)} busy={cancelAction.busy} error={cancelAction.error} onCancel={() => { cancelAction.reset(); setToCancel(null); }} onConfirm={cancelAction.confirm} />
      )}
    </section>
  );
}
