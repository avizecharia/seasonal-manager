import { useState } from 'react';
import { Filterable, FilterField, optionsFromRows } from '@seasonal-manager/client-utils';
import { InventoryRow, ProductAvailabilityRow, Season } from '@seasonal-manager/shared-types';
import { InventoryView } from './InventoryTable';
import { AvailabilityView } from './AvailabilityTable';
import { useAvailability, useInventory } from '../Control/Inventory.controll';

const inventoryFilters: FilterField<InventoryRow>[] = [
  { kind: 'text', key: 'product', label: 'מוצר', placeholder: 'שם מוצר...', text: (r) => r.productName },
  { kind: 'select', key: 'supplier', label: 'ספק', allLabel: 'הכל', options: optionsFromRows((r: InventoryRow) => r.supplierName), value: (r) => r.supplierName },
  { kind: 'select', key: 'grade', label: 'דרגה', allLabel: 'הכל', options: optionsFromRows((r: InventoryRow) => r.gradeLabel ?? ''), value: (r) => r.gradeLabel ?? '' },
  { kind: 'select', key: 'category', label: 'קטגוריה', allLabel: 'הכל', options: optionsFromRows((r: InventoryRow) => r.speciesLabel ?? ''), value: (r) => r.speciesLabel ?? '' },
];

const availabilityFilters: FilterField<ProductAvailabilityRow>[] = [
  { kind: 'text', key: 'product', label: 'מוצר', placeholder: 'שם מוצר...', text: (r) => r.productName },
  { kind: 'select', key: 'supplier', label: 'ספק', allLabel: 'הכל', options: optionsFromRows((r: ProductAvailabilityRow) => r.supplierName ?? ''), value: (r) => r.supplierName ?? '' },
  { kind: 'select', key: 'grade', label: 'דרגה', allLabel: 'הכל', options: optionsFromRows((r: ProductAvailabilityRow) => r.gradeLabel ?? ''), value: (r) => r.gradeLabel ?? '' },
  { kind: 'select', key: 'category', label: 'קטגוריה', allLabel: 'הכל', options: optionsFromRows((r: ProductAvailabilityRow) => r.speciesLabel ?? ''), value: (r) => r.speciesLabel ?? '' },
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
