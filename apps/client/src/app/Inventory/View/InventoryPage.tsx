import { useState } from 'react';
import { Season } from '@seasonal-manager/shared-types';
import { InventoryView } from './InventoryTable';
import { AvailabilityView } from './AvailabilityTable';
import { useAvailability, useInventory } from '../Control/Inventory.controll';

export function InventoryPage({ season }: { season: Season }) {
  const [byProduct, setByProduct] = useState(false);
  const { data: rows, error } = useInventory(season.id);
  const { data: availability, error: availabilityError } = useAvailability(season.id);
  const activeError = byProduct ? availabilityError : error;
  const activeRows = byProduct ? availability : rows;
  return (
    <section>
      <h2>מלאי - {season.name}</h2>
      <div className="tabs">
        <button className={byProduct ? '' : 'active'} onClick={() => setByProduct(false)}>מלאי מפורט</button>
        <button className={byProduct ? 'active' : ''} onClick={() => setByProduct(true)}>לפי מוצר</button>
      </div>
      {activeError && <div className="status error">שגיאה בטעינת המלאי</div>}
      {!activeError && activeRows === null && <div className="status">טוען...</div>}
      {!byProduct && rows && <InventoryView rows={rows} />}
      {byProduct && availability && <AvailabilityView rows={availability} />}
    </section>
  );
}
