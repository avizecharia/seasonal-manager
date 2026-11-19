import { Filterable, FilterField, optionsFromRows } from '@seasonal-manager/client-utils';
import { ProductAvailabilityRow, Season } from '@seasonal-manager/shared-types';
import { inventoryDisplayRows } from '../../Helpers/Inventory/InventoryDisplay.helpers';
import { InventoryView } from './InventoryTable';
import { useAvailability, useInventory } from '../../Hooks/Inventory/Inventory.controll';

const inventoryFilters: FilterField<ProductAvailabilityRow>[] = [
  { kind: 'text', key: 'product', label: 'מוצר', placeholder: 'שם מוצר...', text: (r) => r.productName },
  { kind: 'select', key: 'supplier', label: 'ספק', allLabel: 'הכל', options: optionsFromRows((r: ProductAvailabilityRow) => r.supplierName ?? ''), value: (r) => r.supplierName ?? '' },
  { kind: 'select', key: 'grade', label: 'דרגה', allLabel: 'הכל', options: optionsFromRows((r: ProductAvailabilityRow) => r.gradeLabel ?? ''), value: (r) => r.gradeLabel ?? '' },
  { kind: 'select', key: 'category', label: 'קטגוריה', allLabel: 'הכל', options: optionsFromRows((r: ProductAvailabilityRow) => r.speciesLabel ?? ''), value: (r) => r.speciesLabel ?? '' },
];

export function InventoryPage({ season }: { season: Season }) {
  const { data: rows, error } = useInventory(season.id);
  const { data: availability, error: availabilityError } = useAvailability(season.id);
  const activeError = error || availabilityError;
  const loading = rows === null || availability === null;
  return (
    <section>
      <h2>מלאי - {season.name}</h2>
      {activeError && <div className="status error">שגיאה בטעינת המלאי</div>}
      {!activeError && loading && <div className="status">טוען...</div>}
      {!activeError && !loading && availability && (
        <Filterable rows={availability} fields={inventoryFilters}>
          {(filtered) => <InventoryView rows={inventoryDisplayRows(filtered, rows ?? [])} />}
        </Filterable>
      )}
    </section>
  );
}
