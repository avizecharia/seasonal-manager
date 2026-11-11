import { GoodsType, Season } from '@seasonal-manager/shared-types';
import { useGoodsReceiptForm } from '../controllers/goods-receipt.controller';
import { productLabel } from '../helpers/receipt-form.helper';

/** רכיב תצוגה בלבד: כל הלוגיקה בבקר (controllers/goods-receipt.controller.ts). */
export function GoodsReceiptForm({ onSaved, season }: { onSaved: (boxes: number) => void; season?: Season }) {
  const { seasons, suppliers, products, lines, errors, saving, loadError, values, set, setLine, addLine, removeLine, submit } =
    useGoodsReceiptForm(onSaved, season);
  const { seasonId, supplierId, type, percent, unitCost, receivedAt } = values;
  const setSeasonId = set.seasonId, setSupplierId = set.supplierId, setType = set.type, setPercent = set.percent, setUnitCost = set.unitCost, setReceivedAt = set.receivedAt;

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
          {lines.length > 1 && <button type="button" className="link" onClick={() => removeLine(i)}>הסר</button>}
        </div>
      ))}
      <button type="button" className="secondary" onClick={() => addLine()}>+ הוסף שורה</button>

      {errors.length > 0 && (
        <ul className="errors" role="alert">{errors.map((er, i) => <li key={i}>{er}</li>)}</ul>
      )}
      <button type="submit" className="primary" disabled={saving}>{saving ? 'שומר...' : 'שמור קבלה'}</button>
    </form>
  );
}
