import { FormEvent, useEffect, useState } from 'react';
import {
  CreateGoodsReceiptInput, GoodsType, GRADE_LABELS, Product, Season, Supplier, validateGoodsReceiptInput,
} from '@seasonal-manager/shared-types';
import { ApiError, createGoodsReceipt, fetchProducts, fetchSeasons, fetchSuppliers } from './api';

interface LineState { productId: string; boxCount: string; itemsPerBox: string }
const emptyLine = (): LineState => ({ productId: '', boxCount: '', itemsPerBox: '' });
const today = () => new Date().toISOString().slice(0, 10);
const productLabel = (p: Product) => (p.grade ? `${p.name} - ${GRADE_LABELS[p.grade]}` : p.name);

/** ממיר את מצב הטופס (מחרוזות) לקלט ל-API. שדה ריק נשאר לא מוגדר ונתפס בוולידציה. */
export function formToInput(f: {
  seasonId: string; supplierId: string; type: GoodsType; percent: string; unitCost: string; receivedAt: string; lines: LineState[];
}): unknown {
  const n = (s: string) => (s.trim() === '' ? undefined : Number(s));
  const input: Record<string, unknown> = {
    seasonId: n(f.seasonId), supplierId: n(f.supplierId), type: f.type, receivedAt: f.receivedAt,
    lines: f.lines.map((l) => ({ productId: n(l.productId), boxCount: n(l.boxCount), itemsPerBox: n(l.itemsPerBox) })),
  };
  if (f.type === GoodsType.Consignment) input['consignmentPercent'] = n(f.percent);
  else if (n(f.unitCost) !== undefined) input['unitCost'] = n(f.unitCost);
  return input;
}

export function GoodsReceiptForm({ onSaved, season }: { onSaved: (boxes: number) => void; season?: Season }) {
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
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

  useEffect(() => {
    Promise.all([fetchSeasons(), fetchSuppliers()])
      .then(([s, sup]) => {
        setSeasons(s);
        setSuppliers(sup);
        if (!season && s[0]) setSeasonId(String(s[0].id));
      })
      .catch(() => setLoadError(true));
  }, []);

  useEffect(() => {
    if (!seasonId) return;
    setProducts([]);
    setLines([emptyLine()]);
    fetchProducts(Number(seasonId)).then(setProducts).catch(() => setLoadError(true));
  }, [seasonId]);

  const setLine = (i: number, patch: Partial<LineState>) =>
    setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const raw = formToInput({ seasonId, supplierId, type, percent, unitCost, receivedAt, lines });
    const checked = validateGoodsReceiptInput(raw);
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

  if (loadError) return <div className="status error">שגיאה בטעינת הנתונים</div>;

  return (
    <form className="form" onSubmit={submit} noValidate>
      <h2>קבלת סחורה</h2>
      {season ? (
        <p className="season-fixed">עונה: <strong>{season.name}</strong></p>
      ) : (
        <label>עונה
          <select value={seasonId} onChange={(e) => setSeasonId(e.target.value)}>
            {seasons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
      )}
      <label>ספק
        <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
          <option value="">בחר ספק</option>
          {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <fieldset>
        <legend>סוג סחורה</legend>
        <label className="inline"><input type="radio" name="type" checked={type === GoodsType.Regular} onChange={() => setType(GoodsType.Regular)} /> קנייה רגילה</label>
        <label className="inline"><input type="radio" name="type" checked={type === GoodsType.Consignment} onChange={() => setType(GoodsType.Consignment)} /> קונסיגנציה</label>
      </fieldset>
      {type === GoodsType.Consignment ? (
        <label>אחוז לספק (%)
          <input inputMode="decimal" value={percent} onChange={(e) => setPercent(e.target.value)} placeholder="למשל 25" />
        </label>
      ) : (
        <label>מחיר קנייה ליחידה (₪, לא חובה)
          <input inputMode="decimal" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} />
        </label>
      )}
      <label>תאריך קבלה
        <input type="date" value={receivedAt} onChange={(e) => setReceivedAt(e.target.value)} />
      </label>

      <h3>שורות</h3>
      {lines.map((l, i) => (
        <div className="line" key={i}>
          <select aria-label={`מוצר בשורה ${i + 1}`} value={l.productId} onChange={(e) => setLine(i, { productId: e.target.value })}>
            <option value="">בחר מוצר</option>
            {products.map((p) => <option key={p.id} value={p.id}>{productLabel(p)}</option>)}
          </select>
          <input aria-label={`מספר קרטונים בשורה ${i + 1}`} inputMode="numeric" placeholder="קרטונים" value={l.boxCount} onChange={(e) => setLine(i, { boxCount: e.target.value })} />
          <input aria-label={`יחידות בקרטון בשורה ${i + 1}`} inputMode="numeric" placeholder="יחידות בקרטון" value={l.itemsPerBox} onChange={(e) => setLine(i, { itemsPerBox: e.target.value })} />
          {lines.length > 1 && <button type="button" className="link" onClick={() => setLines((ls) => ls.filter((_, idx) => idx !== i))}>הסר</button>}
        </div>
      ))}
      <button type="button" className="secondary" onClick={() => setLines((ls) => [...ls, emptyLine()])}>+ הוסף שורה</button>

      {errors.length > 0 && (
        <ul className="errors" role="alert">{errors.map((er, i) => <li key={i}>{er}</li>)}</ul>
      )}
      <button type="submit" className="primary" disabled={saving}>{saving ? 'שומר...' : 'שמור קבלה'}</button>
    </form>
  );
}
