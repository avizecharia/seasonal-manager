import { Season } from '@seasonal-manager/shared-types';
import { EntityCreateFlow } from '@seasonal-manager/client-utils';
import { useProductBuyers, useProducts } from '../Control/Product.controll';
import { ProductBuyersPanel } from './ProductBuyersPanel';
import { ProductForm } from './ProductForm';
import { ProductTable } from './ProductTable';

export function ProductsPage({ season }: { season: Season }) {
  const { products, error, reload, changeCarryOver } = useProducts(season.id);
  const buyers = useProductBuyers(season.id);
  return (
    <section>
      <EntityCreateFlow
        heading={`מוצרים - ${season.name}`}
        addLabel="+ מוצר חדש"
        modalTitle="מוצר חדש"
        savedNotice="המוצר נשמר בהצלחה ומופיע ברשימה"
        onCreated={reload}
        renderForm={(onCreated) => <ProductForm season={season} onCreated={onCreated} />}
      />
      {error && <div className="status error">שגיאה בטעינת המוצרים</div>}
      {!error && products === null && <div className="status">טוען...</div>}
      {products && <ProductTable products={products} onChangeCarryOver={changeCarryOver} onBuyers={buyers.open} />}
      {buyers.isOpen && buyers.error && <div className="status error">שגיאה בטעינת הקונים</div>}
      {buyers.buyers && <ProductBuyersPanel data={buyers.buyers} onClose={buyers.close} />}
    </section>
  );
}
