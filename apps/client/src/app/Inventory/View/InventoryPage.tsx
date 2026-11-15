import { useState } from 'react';
import { Filterable, FilterField } from '@seasonal-manager/client-utils';
import { InventoryRow, ProductAvailabilityRow, Season } from '@seasonal-manager/shared-types';
import { InventoryView } from './InventoryTable';
import { AvailabilityView } from './AvailabilityTable';
import { useAvailability, useInventory } from '../Control/Inventory.controll';

const inventoryFilters: FilterField<InventoryRow>[] = [
  { kind: 'text', key: 'product', label: 'מוצר', placeholder: 'שם מוצר או ספק...', text: (r) => `${r.productName} ${r.supplierName}` },
];

const availabilityFilters: FilterField<ProductAvailabilityRow>[] = [
  { kind: 'text', key: 'product', label: 'מוצר', placeholder: 'שם מוצר...', text: (r) => r.productName },
];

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
      {!byProduct && rows && (
        <Filterable rows={rows} fields={inventoryFilters}>
          {(filtered) => <InventoryView rows={filtered} />}
        </Filterable>
      )}
      {byProduct && availability && (
        <Filterable rows={availability} fields={availabilityFilters}>
          {(filtered) => <AvailabilityView rows={filtered} />}
        </Filterable>
      )}
    </section>
  );
}
