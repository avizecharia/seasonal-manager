import { Season } from '@seasonal-manager/shared-types';
import { useProducts } from '../Control/Product.controll';
import { ProductForm } from './ProductForm';
import { ProductTable } from './ProductTable';

export function ProductsPage({ season }: { season: Season }) {
  const { products, error, reload, changeMoisture } = useProducts(season.id);
  return (
    <section>
      <h2>מוצרים - {season.name}</h2>
      {error && <div className="status error">שגיאה בטעינת המוצרים</div>}
      {!error && products === null && <div className="status">טוען...</div>}
      {products && <ProductTable products={products} onChangeMoisture={changeMoisture} />}
      <ProductForm season={season} onCreated={reload} />
    </section>
  );
}
