import { useActionAsync as useAsync } from '../../Helpers/Shared/BusinessData.helpers';
import { useBusinessDataRefresh } from '../../Helpers/Shared/BusinessData.helpers';
import { useReloadable } from '@seasonal-manager/client-utils';
import { dispatchAlertsChanged } from '../../Helpers/Shared/Alerts.helpers';
import { useEntityForm } from '@seasonal-manager/client-utils';
import { useState } from 'react';
import { Product, Season, validateProductInput, validateProductUpdate } from '@seasonal-manager/shared-types';
import { fetchSuppliers } from '../../Services/Supplier/Supplier.servise';


import { editFormToInput, emptyProductForm, productFormToInput, productToEditForm } from '../../Helpers/Product/Product.helpers';
import { createProduct, fetchProducts, updateProduct, fetchProductBuyers } from '../../Services/Product/Product.servise';

export function useProducts(seasonId: number, includeArchived = false) {
  const { data, error, refreshError, reload, update } = useReloadable(() => fetchProducts(seasonId, undefined, includeArchived), [seasonId, includeArchived]);
  useBusinessDataRefresh('action',reload,seasonId);
  return { products: data, error, refreshError, reload, update };
}

export function useProductEditForm(product: Product, onSaved: () => void) {
  return useEntityForm({
    initial: () => productToEditForm(product),
    validate: (values) => validateProductUpdate(editFormToInput(values)),
    save: (input) => updateProduct(product.id, input),
    onSaved: () => { dispatchAlertsChanged(); onSaved(); },
    reset: (current) => current,
  });
}

export function useProductForm(season: Season, onCreated: () => void) {
  const suppliers = useAsync(fetchSuppliers, []);
  const products = useAsync(() => fetchProducts(season.id), [season.id]);
  const { values, errors, saving, setField, submit } = useEntityForm({
    initial: emptyProductForm,
    validate: (values) => validateProductInput(productFormToInput(season.id, values)),
    save: createProduct,
    onSaved: () => { dispatchAlertsChanged(); onCreated(); },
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
