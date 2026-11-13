import { Season } from '@seasonal-manager/shared-types';
import { EntityCreateFlow } from '@seasonal-manager/client-utils';
import { PurchaseForm } from './PurchaseForm';
import { PurchaseList } from './PurchaseList';
import { usePurchases } from '../Control/Purchase.controll';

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
      <PurchaseList seasonId={season.id} actions={actions} />
    </section>
  );
}
