import { FormEvent, useState } from 'react';
import { Season, validateProductInput } from '@seasonal-manager/shared-types';
import { fetchSuppliers } from '../../Supplier/Service/Supplier.servise';
import { ApiError } from '@seasonal-manager/client-utils';
import { useAsync } from '@seasonal-manager/client-utils';
import { ProductFormState, emptyProductForm, productFormToInput } from '../Helpers/Product.helpers';
import { createProduct, fetchProducts, setProductCarryOver, fetchProductBuyers } from '../Service/Product.servise';

export function useProducts(seasonId: number) {
  const [reloadKey, setReloadKey] = useState(0);
  const { data, error } = useAsync(() => fetchProducts(seasonId), [seasonId, reloadKey]);
  const reload = () => setReloadKey((k) => k + 1);
  const changeCarryOver = async (id: number, carryOver: boolean) => {
    await setProductCarryOver(id, carryOver);
    reload();
  };
  return { products: data, error, reload, changeCarryOver };
}

export function useProductForm(season: Season, onCreated: () => void) {
  const suppliers = useAsync(fetchSuppliers, []);
  const products = useAsync(() => fetchProducts(season.id), [season.id]);
  const [values, setValues] = useState<ProductFormState>(emptyProductForm);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const setField = <K extends keyof ProductFormState>(field: K, value: ProductFormState[K]) =>
    setValues((current) => ({ ...current, [field]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const checked = validateProductInput(productFormToInput(season.id, values));
    if ('errors' in checked) return setErrors(checked.errors);
    setErrors([]);
    setSaving(true);
    try {
      await createProduct(checked.value);
      setValues((current) => ({ ...emptyProductForm, supplierId: current.supplierId }));
      onCreated();
    } catch (err) {
      setErrors(err instanceof ApiError && err.errors.length ? err.errors : [(err as Error).message || 'שגיאה בשמירה']);
    } finally {
      setSaving(false);
    }
  }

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

