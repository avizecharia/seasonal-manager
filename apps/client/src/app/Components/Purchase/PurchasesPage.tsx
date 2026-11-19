import { GoodsType, GOODS_TYPE_LABELS, PurchaseRecord, PurchaseStatus, PURCHASE_STATUS_LABELS, Season } from '@seasonal-manager/shared-types';
import { EntityCreateFlow, Filterable, FilterField, optionsFromRows } from '@seasonal-manager/client-utils';
import { PurchaseForm } from './PurchaseForm';
import { PurchaseList } from './PurchaseList';
import { usePurchases } from '../../Hooks/Purchase/Purchase.controll';

const purchaseFilters: FilterField<PurchaseRecord>[] = [
  { kind: 'select', key: 'supplier', label: 'ספק', allLabel: 'כל הספקים', options: optionsFromRows<PurchaseRecord>((p) => p.supplierName), value: (p) => p.supplierName },
  { kind: 'select', key: 'status', label: 'סטטוס', allLabel: 'כל הסטטוסים', options: Object.values(PurchaseStatus).map((value) => ({ value, label: PURCHASE_STATUS_LABELS[value] })), value: (p) => p.status },
  { kind: 'select', key: 'type', label: 'סוג רכישה', allLabel: 'כל הסוגים', options: Object.values(GoodsType).map((value) => ({ value, label: GOODS_TYPE_LABELS[value] })), value: (p) => p.type },
  { kind: 'date', key: 'createdAt', label: 'תאריך', date: (p) => p.createdAt },
];

export function PurchasesPage({ season }: { season: Season }) {
  const actions = usePurchases(season.id);
  return (
    <section className="purchases-page stack">
      <EntityCreateFlow
        heading="רכישות"
        addLabel="+ רכישה חדשה"
        modalTitle="רכישה חדשה"
        savedNotice="הרכישה נשמרה בהצלחה ומופיעה ברשימה"
        onCreated={actions.reload}
        renderForm={(onCreated) => <PurchaseForm season={season} onCreated={onCreated} />}
      />
      {actions.purchases ? (
        <Filterable rows={actions.purchases} fields={purchaseFilters}>
          {(rows) => <PurchaseList season={season} seasonId={season.id} actions={{ ...actions, purchases: rows }} />}
        </Filterable>
      ) : (
        <PurchaseList season={season} seasonId={season.id} actions={actions} />
      )}
    </section>
  );
}
