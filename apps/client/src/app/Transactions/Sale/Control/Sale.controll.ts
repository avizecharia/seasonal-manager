import { useLinesState } from '@seasonal-manager/client-utils';
import { messageOf } from '@seasonal-manager/client-utils';
import { FormEvent, useMemo, useRef, useState } from 'react';
import { OrderEditData, CreatedSale, OrderStatus, SaleMode, Season, validateSaleInput } from '@seasonal-manager/shared-types';
import { fetchCustomers } from '../../../Partners/Customer/Service/Customer.servise';
import { fetchInventory } from '../../../Inventory/Service/Inventory.servise';

import { useAsync } from '@seasonal-manager/client-utils';
import { SaleLineState, emptySaleLine, groupInventory, quantityErrors, saleFormToInput, saleTotal } from '../Helpers/Sale.helpers';
import { getJson, patchBody } from '@seasonal-manager/client-utils';
import { activateOrder, cancelOrder, createSale, fetchOrderGroups, fetchSaleGroups, fetchSales, markOrderPickedUp } from '../Service/Sale.servise';

export function useSaleForm(season: Season, onSaved: (sale: CreatedSale) => void, edit?: { id: number; data: OrderEditData }) {
  const [selectedSeasonId, setSeasonId] = useState(season.id);
  const [reloadKey, setReloadKey] = useState(0);
  const customers = useAsync(fetchCustomers, []);
  const inventory = useAsync(() => fetchInventory(selectedSeasonId), [selectedSeasonId, reloadKey]);
  const groups = useMemo(() => {
    const merged = new Map((inventory.data ?? []).map((r) => [r.boxId, r]));
    for (const r of (edit?.data.input.seasonId === selectedSeasonId ? edit.data.inventory : [])) merged.set(r.boxId, r);
    return groupInventory([...merged.values()]);
  }, [inventory.data, edit, selectedSeasonId]);
  const [customerId, setCustomerId] = useState(edit ? String(edit.data.input.customerId) : '');
  const [mode, setMode] = useState<SaleMode>(edit ? SaleMode.PreOrder : SaleMode.OnSpot);
  const [draft, setDraft] = useState(edit?.data.input.status === OrderStatus.Draft);
  const [lines, setLines] = useState<SaleLineState[]>(() => {
    if (!edit) return [emptySaleLine()];
    return groupInventory(edit.data.inventory).map((g) => ({ groupKey: g.key, quantity: String(g.boxIds.length), overridePrice: String(edit.data.input.lines.find((l) => l.boxId === g.boxIds[0])?.overridePrice ?? '') }));
  });
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const { lineError, setLine, addLine, removeLine } = useLinesState(lines, setLines, emptySaleLine, 'groupKey', { clearOnChange: true });

  const inFlight = useRef(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;
    const overStock = quantityErrors(lines, groups);
    if (overStock.length) return setErrors(overStock);
    const checked = validateSaleInput(saleFormToInput({ seasonId: selectedSeasonId, customerId, mode, lines }, groups));
    if ('errors' in checked) return setErrors(checked.errors);
    if (mode === SaleMode.PreOrder && draft) checked.value.status = OrderStatus.Draft;
    setErrors([]);
    inFlight.current = true;
    setSaving(true);
    try {
      const sale = edit ? await patchBody(`/api/sales/${edit.id}`, { ...checked.value, expectedRevision: edit.data.input.expectedRevision }) : await createSale(checked.value);
      setLines([emptySaleLine()]);
      setReloadKey((k) => k + 1);
      onSaved(sale ?? { linesSaved: checked.value.lines.length, total: saleTotal(lines, groups) });
    } catch (err) {
      setErrors(messageOf(err));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return {
    selectedSeasonId, setSeasonId, customers: customers.data, groups: inventory.data ? groups : null, loadError: customers.error || inventory.error,
    customerId, setCustomerId, mode, setMode, draft, setDraft, lines, setLine, addLine, removeLine, errors, lineError, saving, submit,
  };
}

export const useSales = (seasonId: number) => useAsync(() => fetchSales(seasonId), [seasonId]);

export const useSaleGroups = (seasonId: number) => useAsync(() => fetchSaleGroups(seasonId), [seasonId]);

export function useOrders(seasonId: number) {
  const [reloadKey, setReloadKey] = useState(0);
  const { data, error } = useAsync(() => fetchOrderGroups(seasonId), [seasonId, reloadKey]);

  // Errors propagate to the shared action lifecycle (ActionButton), which shows them and never reports false success.
  async function runAndReload(action: () => Promise<void>) {
    await action();
    setReloadKey((k) => k + 1);
  }

  return {
    orders: data, error,
    reload: () => setReloadKey((k) => k + 1),
    markPickedUp: (saleId: number) => runAndReload(() => markOrderPickedUp(saleId)),
    activate: (saleId: number) => runAndReload(() => activateOrder(saleId)),
    cancel: (saleId: number) => runAndReload(() => cancelOrder(saleId)),
  };
}
