import { FormEvent, useState } from 'react';
import { CreatePurchaseInput, PurchaseStatus, Season, validatePurchaseInput } from '@seasonal-manager/shared-types';
import { ApiError } from '@seasonal-manager/client-utils';
import { useAsync } from '@seasonal-manager/client-utils';
import { fetchSuppliers } from '../../Supplier/Service/Supplier.servise';
import { fetchProducts } from '../../Product/Service/Product.servise';
import {
  activatePurchase, addPurchaseLine, arrivePurchaseLine, createPurchase, fetchPurchaseRecords,
  markPurchaseLineNotArriving, removePurchaseLine,
} from '../Service/Purchase.servise';
import { emptyLine, emptyPurchaseForm, purchaseFormToInput, PurchaseFormState } from '../Helpers/Purchase.helpers';

export const DUPLICATE_LINE_MESSAGE = 'המוצר כבר נמצא בשורה אחרת - הגדל את הכמות בשורה הקיימת';

export function usePurchases(seasonId: number) {
  const { data, error, reload } = useAsync(() => fetchPurchaseRecords(seasonId), [seasonId]);
  const withReload = async <T>(action: Promise<T>): Promise<T> => {
    const result = await action;
    reload();
    return result;
  };
  return {
    purchases: data,
    error,
    reload,
    activate: (id: number) => withReload(activatePurchase(id, 'activate')),
    arriveLine: (purchaseId: number, lineId: number, boxCount: number) =>
      withReload(arrivePurchaseLine(purchaseId, lineId, { boxCount })),
    markNotArriving: (purchaseId: number, lineId: number) => withReload(markPurchaseLineNotArriving(purchaseId, lineId)),
    addLine: (purchaseId: number, line: { productId: number; boxCount: number; itemsPerBox: number }) =>
      withReload(addPurchaseLine(purchaseId, line)),
    removeLine: (purchaseId: number, lineId: number) => withReload(removePurchaseLine(purchaseId, lineId)),
  };
}

export function usePurchaseForm(season: Season, onCreated: () => void) {
  const suppliers = useAsync(fetchSuppliers, []);
  const [values, setValues] = useState<PurchaseFormState>(emptyPurchaseForm);
  const [errors, setErrors] = useState<string[]>([]);
  const [lineError, setLineError] = useState('');
  const [saving, setSaving] = useState(false);
  const products = useAsync(
    () => (values.supplierId ? fetchProducts(season.id, Number(values.supplierId)) : Promise.resolve([])),
    [season.id, values.supplierId],
  );

  const setField = <K extends keyof PurchaseFormState>(key: K, value: PurchaseFormState[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  const setLine = (index: number, patch: Partial<typeof emptyLine>) =>
    setValues((v) => {
      const lines = v.lines.map((l, i) => (i === index ? { ...l, ...patch } : l));
      const next = lines[index];
      if (patch.productId && lines.some((l, i) => i !== index && l.productId === next.productId)) {
        setLineError(DUPLICATE_LINE_MESSAGE);
        lines[index] = { ...next, productId: '', resetTick: (next.resetTick ?? 0) + 1 };
        return { ...v, lines };
      }
      setLineError('');
      return { ...v, lines };
    });
  const addLine = () => setValues((v) => ({ ...v, lines: [...v.lines, { ...emptyLine }] }));
  const removeLine = (index: number) => setValues((v) => ({ ...v, lines: v.lines.filter((_, i) => i !== index) }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const checked = validatePurchaseInput(purchaseFormToInput(season.id, values));
    if ('errors' in checked) return setErrors(checked.errors);
    setErrors([]);
    setSaving(true);
    try {
      await createPurchase(checked.value as CreatePurchaseInput);
      setValues(emptyPurchaseForm);
      onCreated();
    } catch (err) {
      setErrors(err instanceof ApiError && err.errors.length ? err.errors : [(err as Error).message || 'שגיאה בשמירה']);
    } finally {
      setSaving(false);
    }
  }

  return { suppliers: suppliers.data, loadError: suppliers.error, values, errors, lineError, saving, products: products.data ?? [], setField, setLine, addLine, removeLine, submit };
}

export { PurchaseStatus };
