import { useEntityForm, useLinesState } from '@seasonal-manager/client-utils';

import { PurchaseStatus, Season, validatePurchaseInput } from '@seasonal-manager/shared-types';

import { useAsync, useReloadable } from '@seasonal-manager/client-utils';
import { fetchSuppliers } from '../../../Partners/Supplier/Service/Supplier.servise';
import { fetchProducts } from '../../../Product/Service/Product.servise';
import {
  activatePurchase, addPurchaseLine, arrivePurchaseLine, createPurchase, fetchPurchaseRecords,
  markPurchaseLineNotArriving, removePurchase, removePurchaseLine, undoPurchaseArrival,
} from '../Service/Purchase.servise';
import { emptyLine, emptyPurchaseForm, purchaseFormToInput } from '../Helpers/Purchase.helpers';

export { DUPLICATE_LINE_MESSAGE } from '@seasonal-manager/client-utils';

export function usePurchases(seasonId: number) {
  const { data, error, reload, runAndReload } = useReloadable(() => fetchPurchaseRecords(seasonId), [seasonId]);
  return {
    purchases: data,
    error,
    reload,
    activate: (id: number) => runAndReload(() => activatePurchase(id, 'activate')),
    arriveLine: (purchaseId: number, lineId: number, boxCount: number) =>
      runAndReload(() => arrivePurchaseLine(purchaseId, lineId, { boxCount })),
    markNotArriving: (purchaseId: number, lineId: number) => runAndReload(() => markPurchaseLineNotArriving(purchaseId, lineId)),
    addLine: (purchaseId: number, line: { productId: number; boxCount: number; itemsPerBox: number; unitCost?: number }) =>
      runAndReload(() => addPurchaseLine(purchaseId, line)),
    undoArrival: (purchaseId: number, lineId: number) => runAndReload(() => undoPurchaseArrival(purchaseId, lineId)),
    removePurchase: (purchaseId: number) => runAndReload(() => removePurchase(purchaseId)),
    removeLine: (purchaseId: number, lineId: number) => runAndReload(() => removePurchaseLine(purchaseId, lineId)),
  };
}

export function usePurchaseForm(season: Season, onCreated: () => void) {
  const suppliers = useAsync(fetchSuppliers, []);
  const { values, errors, saving, setField, submit, setValues } = useEntityForm({
    initial: emptyPurchaseForm,
    validate: (values) => validatePurchaseInput(purchaseFormToInput(season.id, values)),
    save: createPurchase,
    onSaved: onCreated,
  });
  const products = useAsync(
    () => (values.supplierId ? fetchProducts(season.id, Number(values.supplierId)) : Promise.resolve([])),
    [season.id, values.supplierId],
  );
  const setLines = (action: import('react').SetStateAction<typeof values.lines>) =>
    setValues((current) => ({ ...current, lines: typeof action === 'function' ? action(current.lines) : action }));
  const { lineError, setLine, addLine, removeLine } = useLinesState(values.lines, setLines, () => ({ ...emptyLine }), 'productId', { mergeDuplicatePatch: true });

  return { suppliers: suppliers.data, loadError: suppliers.error, values, errors, lineError, saving, products: products.data ?? [], setField, setLine, addLine, removeLine, submit };
}

export { PurchaseStatus };
