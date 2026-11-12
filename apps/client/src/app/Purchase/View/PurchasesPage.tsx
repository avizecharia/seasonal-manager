import { useState } from 'react';
import { Season } from '@seasonal-manager/shared-types';
import { Modal } from '@seasonal-manager/client-utils';
import { PurchaseForm } from './PurchaseForm';
import { PurchaseList } from './PurchaseList';
import { usePurchases } from '../Control/Purchase.controll';

export function PurchasesPage({ season }: { season: Season }) {
  const actions = usePurchases(season.id);
  const [creating, setCreating] = useState(false);
  const [saved, setSaved] = useState(false);
  const onCreated = () => {
    setCreating(false);
    setSaved(true);
    actions.reload();
  };
  return (
    <section className="purchases-page stack">
      <div className="page-heading">
        <h2>רכישות</h2>
        <button type="button" className="primary" onClick={() => { setSaved(false); setCreating(true); }}>+ רכישה חדשה</button>
      </div>
      {saved && <div className="notice" role="status">הרכישה נשמרה בהצלחה ומופיעה ברשימה</div>}
      <PurchaseList seasonId={season.id} actions={actions} />
      {creating && <Modal title="רכישה חדשה" onClose={() => setCreating(false)}><PurchaseForm season={season} onCreated={onCreated} /></Modal>}
    </section>
  );
}
