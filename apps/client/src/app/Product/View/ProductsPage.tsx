import { Season } from '@seasonal-manager/shared-types';
import { useProductBuyers, useProducts } from '../Control/Product.controll';
import { ProductBuyersPanel } from './ProductBuyersPanel';
import { ProductForm } from './ProductForm';
import { ProductTable } from './ProductTable';

export function ProductsPage({ season }: { season: Season }) {
  const { products, error, reload, changeCarryOver } = useProducts(season.id);
  const buyers = useProductBuyers(season.id);
  return (
    <section>
      <h2>מוצרים - {season.name}</h2>
      {error && <div className="status error">שגיאה בטעינת המוצרים</div>}
      {!error && products === null && <div className="status">טוען...</div>}
      {products && <ProductTable products={products} onChangeCarryOver={changeCarryOver} onBuyers={buyers.open} />}
      {buyers.isOpen && buyers.error && <div className="status error">שגיאה בטעינת הקונים</div>}
      {buyers.buyers && <ProductBuyersPanel data={buyers.buyers} onClose={buyers.close} />}
      <ProductForm season={season} onCreated={reload} />
    </section>
  );
}

