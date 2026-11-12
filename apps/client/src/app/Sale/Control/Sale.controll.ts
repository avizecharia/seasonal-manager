import { FormEvent, useMemo, useState } from 'react';
import { CreatedSale, OrderStatus, SaleMode, Season, validateSaleInput } from '@seasonal-manager/shared-types';
import { fetchCustomers } from '../../Customer/Service/Customer.servise';
import { fetchInventory } from '../../Inventory/Service/Inventory.servise';
import { ApiError } from '@seasonal-manager/client-utils';
import { useAsync } from '@seasonal-manager/client-utils';
import { SaleLineState, emptySaleLine, groupInventory, quantityErrors, saleFormToInput } from '../Helpers/Sale.helpers';
import { activateOrder, cancelOrder, createSale, fetchOrders, fetchSaleGroups, fetchSales, markOrderPickedUp } from '../Service/Sale.servise';

export function useSaleForm(season: Season, onSaved: (sale: CreatedSale) => void) {
  const [reloadKey, setReloadKey] = useState(0);
  const customers = useAsync(fetchCustomers, []);
  const inventory = useAsync(() => fetchInventory(season.id), [season.id, reloadKey]);
  const groups = useMemo(() => groupInventory(inventory.data ?? []), [inventory.data]);
  const [customerId, setCustomerId] = useState('');
  const [mode, setMode] = useState<SaleMode>(SaleMode.OnSpot);
  const [draft, setDraft] = useState(false);
  const [lines, setLines] = useState<SaleLineState[]>([emptySaleLine()]);
  const [errors, setErrors] = useState<string[]>([]);
  const [lineError, setLineError] = useState('');
  const [saving, setSaving] = useState(false);

  const setLine = (index: number, patch: Partial<SaleLineState>) => {
    if (patch.groupKey && lines.some((line, i) => i !== index && line.groupKey === patch.groupKey)) {
      setLineError('המוצר כבר נמצא בשורה אחרת - הגדל את הכמות בשורה הקיימת');
      setLines((current) => current.map((line, i) => (i === index ? { ...line, groupKey: '', resetTick: (line.resetTick ?? 0) + 1 } : line)));
      return;
    }
    setLineError('');
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  };
  const addLine = () => { setLineError(''); setLines((current) => [...current, emptySaleLine()]); };
  const removeLine = (index: number) => { setLineError(''); setLines((current) => current.filter((_, i) => i !== index)); };

  async function submit(event: FormEvent) {
    event.preventDefault();
    const overStock = quantityErrors(lines, groups);
    if (overStock.length) return setErrors(overStock);
    const checked = validateSaleInput(saleFormToInput({ seasonId: season.id, customerId, mode, lines }, groups));
    if ('errors' in checked) return setErrors(checked.errors);
    if (mode === SaleMode.PreOrder && draft) checked.value.status = OrderStatus.Draft;
    setErrors([]);
    setSaving(true);
    try {
      const sale = await createSale(checked.value);
      setLines([emptySaleLine()]);
      setReloadKey((k) => k + 1);
      onSaved(sale);
    } catch (err) {
      setErrors(err instanceof ApiError && err.errors.length ? err.errors : [(err as Error).message || 'שגיאה בשמירה']);
    } finally {
      setSaving(false);
    }
  }

  return {
    customers: customers.data, groups: inventory.data ? groups : null, loadError: customers.error || inventory.error,
    customerId, setCustomerId, mode, setMode, draft, setDraft, lines, setLine, addLine, removeLine, errors, lineError, saving, submit,
  };
}

export const useSales = (seasonId: number) => useAsync(() => fetchSales(seasonId), [seasonId]);

export const useSaleGroups = (seasonId: number) => useAsync(() => fetchSaleGroups(seasonId), [seasonId]);

export function useOrders(seasonId: number) {
  const [reloadKey, setReloadKey] = useState(0);
  const [actionError, setActionError] = useState(false);
  const { data, error } = useAsync(() => fetchOrders(seasonId), [seasonId, reloadKey]);

  async function runAndReload(action: () => Promise<void>) {
    setActionError(false);
    try {
      await action();
      setReloadKey((k) => k + 1);
    } catch {
      setActionError(true);
    }
  }

  return {
    orders: data, error, actionError,
    markPickedUp: (saleId: number) => runAndReload(() => markOrderPickedUp(saleId)),
    activate: (saleId: number) => runAndReload(() => activateOrder(saleId)),
    cancel: (saleId: number) => runAndReload(() => cancelOrder(saleId)),
  };
}

