import { Season } from '@seasonal-manager/shared-types';
import { useSaleGroups } from '../Control/Sale.controll';
import { SaleTable } from './SaleTable';

export function SalesPage({ season }: { season: Season }) {
  const { data: sales, error } = useSaleGroups(season.id);
  return (
    <section>
      <h2>מכירות - {season.name}</h2>
      {error && <div className="status error">שגיאה בטעינת המכירות</div>}
      {!error && sales === null && <div className="status">טוען...</div>}
      {sales && <SaleTable sales={sales} />}
    </section>
  );
}

