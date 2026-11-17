import { useMemo, useState } from 'react';
import { GRADE_LABELS, ProductRow, Season } from '@seasonal-manager/shared-types';
import { EntityCreateFlow, Filterable, FilterField } from '@seasonal-manager/client-utils';
import { useProducts } from '../Control/Product.controll';
import { ProductDetails } from './ProductDetails';
import { ProductForm } from './ProductForm';
import { ProductTable } from './ProductTable';

const productFilters: FilterField<ProductRow>[] = [
  { kind: 'text', key: 'name', label: 'מוצר', placeholder: 'שם מוצר או ספק...', text: (p) => `${p.name} ${p.supplierName}` },
  { kind: 'select', key: 'grade', label: 'דרגה', allLabel: 'הכל', options: Object.entries(GRADE_LABELS).map(([value, label]) => ({ value, label })), value: (p) => p.grade ?? '' },
  { kind: 'select', key: 'carryOver', label: 'נשאר לעונה הבאה', allLabel: 'הכל', options: [{ value: 'yes', label: 'כן' }, { value: 'no', label: 'לא' }], value: (p) => (p.carryOver ? 'yes' : 'no') },
];

export function ProductsPage({ season }: { season: Season }) {
  const [showArchived, setShowArchived] = useState(false);
  const { products, error, reload } = useProducts(season.id, showArchived);
  const fields = useMemo<FilterField<ProductRow>[]>(() => {
    const suppliers = [...new Set((products ?? []).map((p) => p.supplierName))].sort((a, b) => a.localeCompare(b, 'he'));
    const supplier: FilterField<ProductRow> = { kind: 'select', key: 'supplier', label: 'ספק', allLabel: 'הכל', options: suppliers.map((name) => ({ value: name, label: name })), value: (p) => p.supplierName };
    return [productFilters[0], productFilters[1], supplier, ...productFilters.slice(2)];
  }, [products]);
  const [selected, setSelected] = useState<ProductRow | null>(null);
  const [notice, setNotice] = useState('');
  return (
    <section>
      <EntityCreateFlow
        heading={`מוצרים - ${season.name}`}
        addLabel="+ מוצר חדש"
        modalTitle="מוצר חדש"
        savedNotice="המוצר נשמר בהצלחה ומופיע ברשימה"
        onCreated={() => { setNotice(''); reload(); }}
        renderForm={(onCreated) => <ProductForm season={season} onCreated={onCreated} />}
      />
      {notice && <div className="notice" role="status">{notice}</div>}
      {error && <div className="status error">שגיאה בטעינת המוצרים</div>}
      {!error && products === null && <div className="status">טוען...</div>}
      {products && (
        <Filterable
          rows={products}
          fields={fields}
          panelExtra={(
            <label className="archive-toggle">
              <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
              הצג גם מוצרים בארכיון
            </label>
          )}
        >
          {(rows) => <ProductTable products={rows} onSelect={(p) => { setNotice(''); setSelected(p); }} />}
        </Filterable>
      )}
      {selected && (
        <ProductDetails
          product={selected}
          seasonId={season.id}
          onClose={() => setSelected(null)}
          onChanged={reload}
          onDeleted={(result) => { reload(); setNotice(result.archived ? 'המוצר הועבר לארכיון' : 'המוצר נמחק'); }}
          onEdited={() => setNotice('המוצר עודכן בהצלחה')}
        />
      )}
    </section>
  );
      }
