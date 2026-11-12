import { FormEvent, useEffect, useState } from 'react';
import {
  CreateGoodsReceiptInput, GoodsType, ProductRow, PurchaseRecord, PurchaseStatus, Season, validateGoodsReceiptInput,
} from '@seasonal-manager/shared-types';
import { ApiError } from '../../Shared/Dal/Http';
import { LineState, emptyLine, formToInput, today } from '../Helpers/GoodsReceipt.helpers';
import { fetchProducts } from '../../Product/Service/Product.servise';
import { fetchSeasons } from '../../Season/Service/Season.servise';
import { createGoodsReceipt, fetchPurchases } from '../Service/GoodsReceipt.servise';
import { fetchPurchaseRecords } from '../../Purchase/Service/Purchase.servise';
import { useAsync } from '../../Shared/Helpers/UseAsync';

export const usePurchases = (seasonId: number) => useAsync(() => fetchPurchases(seasonId), [seasonId]);

export function useGoodsReceiptForm(onSaved: (boxes: number) => void, season?: Season) {
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [seasonId, setSeasonId] = useState(season ? String(season.id) : '');
  const [purchaseId, setPurchaseId] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [receivedAt, setReceivedAt] = useState(today());
  const [lines, setLines] = useState<LineState[]>([emptyLine()]);
  const [errors, setErrors] = useState<string[]>([]);
  const [lineError, setLineError] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [purchasesLoaded, setPurchasesLoaded] = useState(false);

  useEffect(() => {
    Promise.all([fetchSeasons(), fetchPurchaseRecords(0).catch(() => [])])
      .then(([s]) => {
        setSeasons(s);
        if (!season && s[0]) setSeasonId(String(s[0].id));
        setLoaded(true);
      })
      .catch(() => setLoadError(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setPurchases([]);
    setPurchasesLoaded(false);
    setPurchaseId('');
    setProducts([]);
    setLines([emptyLine()]);
    if (!seasonId) return;
    fetchPurchaseRecords(Number(seasonId))
      .then((ps) => {
        setPurchases(ps.filter((p) => p.status === PurchaseStatus.Active));
        setPurchasesLoaded(true);
      })
      .catch(() => setLoadError(true));
  }, [seasonId]);

  const selectedPurchase = purchases.find((p) => String(p.id) === purchaseId);
  const isConsignment = selectedPurchase?.type === GoodsType.Consignment;

  useEffect(() => {
    setProducts([]);
    setLines([emptyLine()]);
    if (!seasonId || !selectedPurchase) return;
    fetchProducts(Number(seasonId), selectedPurchase.supplierId).then(setProducts).catch(() => setLoadError(true));
  }, [seasonId, purchaseId]);

  const setLine = (i: number, patch: Partial<LineState>) => {
    if (patch.productId && lines.some((l, idx) => idx !== i && l.productId === patch.productId)) {
      setLineError('המוצר כבר נמצא בשורה אחרת - הגדל את הכמות בשורה הקיימת');
      setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, productId: '', resetTick: (l.resetTick ?? 0) + 1 } : l)));
      return;
    }
    setLineError('');
    setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  };
  const addLine = () => { setLineError(''); setLines((ls) => [...ls, emptyLine()]); };
  const removeLine = (i: number) => { setLineError(''); setLines((ls) => ls.filter((_, idx) => idx !== i)); };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const checked = validateGoodsReceiptInput(formToInput({ seasonId, purchaseId, unitCost: isConsignment ? '' : unitCost, receivedAt, lines }));
    if ('errors' in checked) return setErrors(checked.errors);
    setErrors([]);
    setSaving(true);
    try {
      const res = await createGoodsReceipt(checked.value as CreateGoodsReceiptInput);
      onSaved(res.boxesCreated);
    } catch (err) {
      setErrors(err instanceof ApiError && err.errors.length ? err.errors : [(err as Error).message || 'שגיאה בשמירה']);
    } finally {
      setSaving(false);
    }
  }

  return {
    seasons, purchases, purchasesLoaded, selectedPurchase, isConsignment, products, lines, errors, lineError, saving, loadError, loaded,
    values: { seasonId, purchaseId, unitCost, receivedAt },
    set: { seasonId: setSeasonId, purchaseId: setPurchaseId, unitCost: setUnitCost, receivedAt: setReceivedAt },
    setLine, addLine, removeLine, submit,
  };
}
