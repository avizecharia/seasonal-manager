import { useActionAsync as useAsync } from '../../Helpers/Shared/BusinessData.helpers';
import { useState } from 'react';
import { useEntityForm, useLinesState } from '@seasonal-manager/client-utils';

import { PurchaseRecord, PurchaseStatus, Season, validatePurchaseInput } from '@seasonal-manager/shared-types';

import { useReloadable } from '@seasonal-manager/client-utils';
import { dispatchAlertsChanged } from '../../Helpers/Shared/Alerts.helpers';
import { useBusinessDataRefresh } from '../../Helpers/Shared/BusinessData.helpers';
import { fetchSuppliers } from '../../Services/Supplier/Supplier.servise';
import { fetchProducts } from '../../Services/Product/Product.servise';
import {
  updatePurchase, activatePurchase, addPurchaseLine, arrivePurchaseLine, createPurchase, fetchPurchaseRecords,
  markPurchaseLineNotArriving, removePurchase, removePurchaseLine, undoPurchaseArrival,
} from '../../Services/Purchase/Purchase.servise';
import { emptyLine, emptyPurchaseForm, purchaseFormToInput } from '../../Helpers/Purchase/Purchase.helpers';

export { DUPLICATE_LINE_MESSAGE } from '@seasonal-manager/client-utils';

export function usePurchases(seasonId: number) {
  const { data, error, refreshError, reload, update, runAndReload } = useReloadable(() => fetchPurchaseRecords(seasonId), [seasonId]);
  useBusinessDataRefresh('purchase', reload, seasonId);
  return {
    purchases: data,
    error,
    refreshError,
    reload,
    update,
    activate: (id: number) => runAndReload(() => activatePurchase(id, 'activate')).then((r) => { dispatchAlertsChanged(); return r; }),
    arriveLine: (purchaseId: number, lineId: number, boxCount: number, expectedRevision: number) =>
      runAndReload(() => arrivePurchaseLine(purchaseId, lineId, { boxCount, expectedRevision })).then((r) => { dispatchAlertsChanged(); return r; }),
    markNotArriving: (purchaseId: number, lineId: number) => runAndReload(() => markPurchaseLineNotArriving(purchaseId, lineId)).then((r) => { dispatchAlertsChanged(); return r; }),
    addLine: (purchaseId: number, line: { productId: number; boxCount: number; itemsPerBox: number; unitCost?: number; boxPrice?: number }) =>
      runAndReload(() => addPurchaseLine(purchaseId, line)).then((r) => { dispatchAlertsChanged(); return r; }),
    undoArrival: (purchaseId: number, lineId: number) => runAndReload(() => undoPurchaseArrival(purchaseId, lineId)).then((r) => { dispatchAlertsChanged(); return r; }),
    removePurchase: (purchaseId: number) => runAndReload(() => removePurchase(purchaseId)).then((r) => { dispatchAlertsChanged(); return r; }),
    removeLine: (purchaseId: number, lineId: number) => runAndReload(() => removePurchaseLine(purchaseId, lineId)).then((r) => { dispatchAlertsChanged(); return r; }),
  };
}

export function usePurchaseForm(season: Season, onCreated: () => void, purchase?: PurchaseRecord) {
  const [selectedSeasonId, setSeasonId] = useState(season.id);
  const suppliers = useAsync(fetchSuppliers, []);
  const { values, errors, saving, setField, submit, setValues } = useEntityForm({
    initial: () => purchase ? { supplierId: String(purchase.supplierId), type: purchase.type, consignmentPercent: String(purchase.consignmentPercent ?? ''), status: purchase.status === PurchaseStatus.Draft ? PurchaseStatus.Draft as const : PurchaseStatus.Active as const, lines: purchase.lines.map((l) => ({ productId: String(l.productId), boxCount: String(l.boxCount), itemsPerBox: String(l.itemsPerBox), unitCost: String(l.unitCost ?? ''), boxPrice: String(l.boxPrice ?? ''), resetTick: 0 })) } : emptyPurchaseForm,
    validate: (values) => validatePurchaseInput(purchaseFormToInput(selectedSeasonId, values)),
    save: async (input) => { if (purchase) await updatePurchase(purchase.id, { ...input, expectedRevision: purchase.revision ?? 0 }); else await createPurchase(input); },
    onSaved: () => { dispatchAlertsChanged(); onCreated(); },
  });
  const products = useAsync(
    () => (values.supplierId ? fetchProducts(selectedSeasonId, Number(values.supplierId)) : Promise.resolve([])),
    [selectedSeasonId, values.supplierId],
  );
  const setLines = (action: import('react').SetStateAction<typeof values.lines>) =>
    setValues((current) => ({ ...current, lines: typeof action === 'function' ? action(current.lines) : action }));
  const { lineError, setLine, addLine, removeLine } = useLinesState(values.lines, setLines, () => ({ ...emptyLine }), 'productId', { mergeDuplicatePatch: true });

  return { selectedSeasonId, setSeasonId, suppliers: suppliers.data, loadError: suppliers.error, values, errors, lineError, saving, products: products.data ?? [], setField, setLine, addLine, removeLine, submit };
}

export { PurchaseStatus };

