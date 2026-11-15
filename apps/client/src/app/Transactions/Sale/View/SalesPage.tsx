import { Season } from '@seasonal-manager/shared-types';
import { EntityCreateFlow } from '@seasonal-manager/client-utils';
import { useSaleGroups } from '../Control/Sale.controll';
import { SaleForm } from './SaleForm';
import { SaleTable } from './SaleTable';

export function SalesPage({ season }: { season: Season }) {
  const { data: sales, error, reload } = useSaleGroups(season.id);
  return (
    <section className="sales-page stack">
      <EntityCreateFlow
        heading={`מכירות - ${season.name}`}
        addLabel="+ יצירת מכירה"
        modalTitle="יצירת מכירה"
        savedNotice="נשמר בהצלחה"
        onCreated={reload}
        renderForm={(onCreated) => <SaleForm season={season} onSaved={() => onCreated()} />}
      />
      {error && <div className="status error">שגיאה בטעינת המכירות</div>}
      {!error && sales === null && <div className="status">טוען...</div>}
      {sales && <SaleTable sales={sales} onChanged={reload} />}
    </section>
  );
}
