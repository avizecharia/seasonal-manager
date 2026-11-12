import { Season } from '@seasonal-manager/shared-types';
import { PurchaseForm } from './PurchaseForm';
import { PurchaseList } from './PurchaseList';
import { usePurchases } from '../Control/Purchase.controll';

export function PurchasesPage({ season }: { season: Season }) {
  const actions = usePurchases(season.id);
  return (
    <div className="stack">
      <h2>רכישות</h2>
      <PurchaseForm season={season} onCreated={() => actions.reload()} />
      <PurchaseList seasonId={season.id} actions={actions} />
    </div>
  );
}
