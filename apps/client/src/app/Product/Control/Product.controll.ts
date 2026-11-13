import { useReloadable } from '@seasonal-manager/client-utils';
import { useEntityForm } from '@seasonal-manager/client-utils';
import { useState } from 'react';
import { Season, validateProductInput } from '@seasonal-manager/shared-types';
import { fetchSuppliers } from '../../Partners/Supplier/Service/Supplier.servise';

import { useAsync } from '@seasonal-manager/client-utils';
import { emptyProductForm, productFormToInput } from '../Helpers/Product.helpers';
import { createProduct, fetchProducts, setProductCarryOver, fetchProductBuyers } from '../Service/Product.servise';

export function useProducts(seasonId: number) {
  const { data, error, reload } = useReloadable(() => fetchProducts(seasonId), [seasonId]);
  const changeCarryOver = async (id: number, carryOver: boolean) => {
    await setProductCarryOver(id, carryOver);
    reload();
  };
  return { products: data, error, reload, changeCarryOver };
}

export function useProductForm(season: Season, onCreated: () => void) {
  const suppliers = useAsync(fetchSuppliers, []);
  const products = useAsync(() => fetchProducts(season.id), [season.id]);
  const { values, errors, saving, setField, submit } = useEntityForm({
    initial: emptyProductForm,
    validate: (values) => validateProductInput(productFormToInput(season.id, values)),
    save: createProduct,
    onSaved: onCreated,
    reset: (current) => ({ ...emptyProductForm, supplierId: current.supplierId }),
  });

  return { suppliers: suppliers.data, products: products.data, loadError: suppliers.error, values, errors, saving, setField, submit };
}

export function useProductBuyers(seasonId: number) {
  const [productId, setProductId] = useState<number | null>(null);
  const { data, error } = useAsync(
    () => (productId ? fetchProductBuyers(productId, seasonId) : Promise.resolve(null)),
    [productId, seasonId],
  );
  return { buyers: data, error, open: setProductId, close: () => setProductId(null), isOpen: productId !== null };
}

