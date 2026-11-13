import { useState } from 'react';
import { ProductRow, Season } from '@seasonal-manager/shared-types';
import { EntityCreateFlow, Modal } from '@seasonal-manager/client-utils';
import { useProductBuyers, useProducts } from '../Control/Product.controll';
import { ProductBuyersPanel } from './ProductBuyersPanel';
import { ProductEditForm } from './ProductEditForm';
import { ProductForm } from './ProductForm';
import { ProductTable } from './ProductTable';

export function ProductsPage({ season }: { season: Season }) {
  const { products, error, reload } = useProducts(season.id);
  const [editing, setEditing] = useState<ProductRow | null>(null);
  const [saved, setSaved] = useState(false);
  const buyers = useProductBuyers(season.id);
  return (
    <section>
      <EntityCreateFlow
        heading={`מוצרים - ${season.name}`}
        addLabel="+ מוצר חדש"
        modalTitle="מוצר חדש"
        savedNotice="המוצר נשמר בהצלחה ומופיע ברשימה"
        onCreated={() => { setSaved(false); reload(); }}
        renderForm={(onCreated) => <ProductForm season={season} onCreated={onCreated} />}
      />
      {saved && <div className="notice" role="status">המוצר עודכן בהצלחה</div>}
      {error && <div className="status error">שגיאה בטעינת המוצרים</div>}
      {!error && products === null && <div className="status">טוען...</div>}
      {products && <ProductTable products={products} onEdit={(p) => { setSaved(false); setEditing(p); }} onBuyers={buyers.open} />}
      {editing && (
        <Modal title={`עריכת מוצר - ${editing.name}`} onClose={() => setEditing(null)}>
          <ProductEditForm product={editing} onSaved={() => { setEditing(null); setSaved(true); reload(); }} />
        </Modal>
      )}
      {buyers.isOpen && buyers.error && <div className="status error">שגיאה בטעינת הקונים</div>}
      {buyers.buyers && <ProductBuyersPanel data={buyers.buyers} onClose={buyers.close} />}
    </section>
  );
}

