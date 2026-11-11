import { Season } from '@seasonal-manager/shared-types';
import { InventoryView } from '../components/inventory-table';
import { useInventory } from '../controllers/inventory.controller';

export function InventoryPage({ season }: { season: Season }) {
  const { data: rows, error } = useInventory(season.id);
  return (
    <section>
      <h2>מלאי - {season.name}</h2>
      {error && <div className="status error">שגיאה בטעינת המלאי</div>}
      {!error && rows === null && <div className="status">טוען...</div>}
      {rows && <InventoryView rows={rows} />}
    </section>
  );
}
