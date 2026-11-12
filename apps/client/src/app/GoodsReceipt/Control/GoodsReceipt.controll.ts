import { FormEvent, useEffect, useState } from 'react';
import {
  CreateGoodsReceiptInput, GoodsType, ProductRow, Season, Supplier, validateGoodsReceiptInput,
} from '@seasonal-manager/shared-types';
import { ApiError } from '../../Shared/Dal/Http';
import { LineState, emptyLine, formToInput, today } from '../Helpers/GoodsReceipt.helpers';
import { fetchProducts } from '../../Product/Service/Product.servise';
import { fetchSeasons } from '../../Season/Service/Season.servise';
import { fetchSuppliers } from '../../Supplier/Service/Supplier.servise';
import { createGoodsReceipt, fetchPurchases } from '../Service/GoodsReceipt.servise';
import { useAsync } from '../../Shared/Helpers/UseAsync';

export const usePurchases = (seasonId: number) => useAsync(() => fetchPurchases(seasonId), [seasonId]);

export function useGoodsReceiptForm(onSaved: (boxes: number) => void, season?: Season) {
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [seasonId, setSeasonId] = useState(season ? String(season.id) : '');
  const [supplierId, setSupplierId] = useState('');
  const [type, setType] = useState<GoodsType>(GoodsType.Regular);
  const [percent, setPercent] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [receivedAt, setReceivedAt] = useState(today());
  const [lines, setLines] = useState<LineState[]>([emptyLine()]);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    Promise.all([fetchSeasons(), fetchSuppliers()])
      .then(([s, sup]) => {
        setSeasons(s);
        setSuppliers(sup);
        if (!season && s[0]) setSeasonId(String(s[0].id));
        setLoaded(true);
      })
      .catch(() => setLoadError(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setProducts([]);
    setLines([emptyLine()]);
    if (!seasonId || !supplierId) return;
    fetchProducts(Number(seasonId), Number(supplierId)).then(setProducts).catch(() => setLoadError(true));
  }, [seasonId, supplierId]);

  const setLine = (i: number, patch: Partial<LineState>) =>
    setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  const addLine = () => setLines((ls) => [...ls, emptyLine()]);
  const removeLine = (i: number) => setLines((ls) => ls.filter((_, idx) => idx !== i));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const checked = validateGoodsReceiptInput(formToInput({ seasonId, supplierId, type, percent, unitCost, receivedAt, lines }));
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
    seasons, suppliers, products, lines, errors, saving, loadError, loaded,
    values: { seasonId, supplierId, type, percent, unitCost, receivedAt },
    set: { seasonId: setSeasonId, supplierId: setSupplierId, type: setType, percent: setPercent, unitCost: setUnitCost, receivedAt: setReceivedAt },
    setLine, addLine, removeLine, submit,
  };
}

