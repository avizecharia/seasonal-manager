import { VirtualList, Filterable, FilterField, optionsFromRows } from '@seasonal-manager/client-utils';
import { InventoryRow, ProductAvailabilityRow, Season } from '@seasonal-manager/shared-types';
import { InventoryView } from './InventoryTable';
import { useAvailability, useInventory } from '../Control/Inventory.controll';

const inventoryFilters: FilterField<ProductAvailabilityRow>[] = [
  { kind: 'text', key: 'product', label: 'מוצר', placeholder: 'שם מוצר...', text: (r) => r.productName },
  { kind: 'select', key: 'supplier', label: 'ספק', allLabel: 'הכל', options: optionsFromRows((r: ProductAvailabilityRow) => r.supplierName ?? ''), value: (r) => r.supplierName ?? '' },
  { kind: 'select', key: 'grade', label: 'דרגה', allLabel: 'הכל', options: optionsFromRows((r: ProductAvailabilityRow) => r.gradeLabel ?? ''), value: (r) => r.gradeLabel ?? '' },
  { kind: 'select', key: 'category', label: 'קטגוריה', allLabel: 'הכל', options: optionsFromRows((r: ProductAvailabilityRow) => r.speciesLabel ?? ''), value: (r) => r.speciesLabel ?? '' },
];

const groupKey = (productId: number | undefined, supplierName: string | undefined) =>
  `${productId ?? ''}|${supplierName ?? ''}`;

export function InventoryPage({ season }: { season: Season }) {
  const { data: rows, error } = useInventory(season.id);
  const { data: availability, error: availabilityError } = useAvailability(season.id);
  const activeError = error || availabilityError;
  const loading = rows === null || availability === null;
  const boxesByGroup = new Map<string, InventoryRow[]>();
  for (const box of rows ?? []) {
    const key = groupKey(box.productId, box.supplierName);
    const list = boxesByGroup.get(key);
    if (list) list.push(box);
    else boxesByGroup.set(key, [box]);
  }
  return (
    <section>
      <h2>מלאי - {season.name}</h2>
      {activeError && <div className="status error">שגיאה בטעינת המלאי</div>}
      {!activeError && loading && <div className="status">טוען...</div>}
      {!activeError && !loading && availability && (
        <Filterable rows={availability} fields={inventoryFilters}>
          {(filtered) => (
            <div className="inventory-groups">
              {filtered.length === 0 && <div className="status">אין מלאי בעונה הזו</div>}
              <VirtualList rows={filtered} rowKey={(g) => groupKey(g.productId, g.supplierName)} estimate={380}>{(g) => {
                const key = groupKey(g.productId, g.supplierName);
                const boxes = boxesByGroup.get(key) ?? [];
                return (
                  <div className="inventory-group" key={key}>
                    <div className="inventory-group-summary">
                      <span className="inventory-group-title">
                        {g.productName}
                        {g.gradeLabel ? ` - ${g.gradeLabel}` : ''}
                        {g.speciesLabel ? ` (${g.speciesLabel})` : ''}
                      </span>
                      {g.supplierName && <span className="inventory-group-supplier">{g.supplierName}</span>}
                      <span className="inventory-group-stat">
                        מלאי פיזי: <span className="stock-physical">{g.physical}</span>
                      </span>
                      <span className="inventory-group-stat">
                        תפוס (הזמנות): <span className="stock-reserved">{g.reserved}</span>
                      </span>
                      <span className="inventory-group-stat">
                        זמין: <span className="stock-available">{g.available}</span>
                      </span>
                    </div>
                    {boxes.length > 0 ? (
                      <InventoryView rows={boxes} />
                    ) : (
                      <div className="status">כל הקרטונים בקבוצה זו תפוסים או נמכרו</div>
                    )}
                  </div>
                );
              }}</VirtualList>
            </div>
          )}
        </Filterable>
      )}
    </section>
  );
  }
