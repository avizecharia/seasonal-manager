import { FormEvent, useState } from 'react';
import { CreatePurchaseInput, PurchaseStatus, Season, validatePurchaseInput } from '@seasonal-manager/shared-types';
import { ApiError } from '../../Shared/Dal/Http';
import { useAsync } from '../../Shared/Helpers/UseAsync';
import { fetchSuppliers } from '../../Supplier/Service/Supplier.servise';
import { activatePurchase, createPurchase, fetchPurchaseRecords, fulfillPurchase } from '../Service/Purchase.servise';
import { emptyPurchaseForm, purchaseFormToInput, PurchaseFormState } from '../Helpers/Purchase.helpers';

export function usePurchases(seasonId: number) {
  const { data, error, reload } = useAsync(() => fetchPurchaseRecords(seasonId), [seasonId]);
  const act = async (id: number, action: 'activate' | 'fulfill') => {
    await (action === 'activate' ? activatePurchase(id) : fulfillPurchase(id));
    reload();
  };
  return { purchases: data, error, reload, act };
}

export function usePurchaseForm(season: Season, onCreated: () => void) {
  const suppliers = useAsync(fetchSuppliers, []);
  const [values, setValues] = useState<PurchaseFormState>(emptyPurchaseForm);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const setField = <K extends keyof PurchaseFormState>(key: K, value: PurchaseFormState[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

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

  return { suppliers: suppliers.data, loadError: suppliers.error, values, errors, saving, setField, submit };
}

export { PurchaseStatus };
