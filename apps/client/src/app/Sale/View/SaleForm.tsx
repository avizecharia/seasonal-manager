import { CreatedSale, SALE_MODE_LABELS, SaleMode, Season } from '@seasonal-manager/shared-types';
import { formatMoney } from '../../Shared/Helpers/Money.helpers';
import { useSaleForm } from '../Control/Sale.controll';
import { inventoryLabel, saleTotal } from '../Helpers/Sale.helpers';

export function SaleForm({ season, onSaved }: { season: Season; onSaved: (sale: CreatedSale) => void }) {
  const form = useSaleForm(season, onSaved);
  const { customers, rows, lines } = form;

  if (form.loadError) return <div className="status error">שגיאה בטעינת הנתונים</div>;
  if (!customers || !rows) return <div className="status">טוען...</div>;

  return (
    <form className="form" onSubmit={form.submit} noValidate>
      <h2>מכירה בחנות - {season.name}</h2>
      <label>לקוח
        <select value={form.customerId} onChange={(e) => form.setCustomerId(e.target.value)}>
          <option value="">בחר לקוח</option>
          {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <fieldset>
        <legend>סוג מכירה</legend>
        {[SaleMode.OnSpot, SaleMode.PreOrder].map((option) => (
          <label className="inline" key={option}>
            <input type="radio" name="mode" checked={form.mode === option} onChange={() => form.setMode(option)} /> {SALE_MODE_LABELS[option]}
          </label>
        ))}
      </fieldset>
      {lines.map((line, i) => (
        <div className="line" key={i}>
          <select aria-label={`פריט בשורה ${i + 1}`} value={line.boxId} onChange={(e) => form.setLine(i, { boxId: e.target.value })}>
            <option value="">בחר פריט</option>
            {rows.map((r) => <option key={r.boxId} value={r.boxId}>{inventoryLabel(r)}</option>)}
          </select>
          <input aria-label={`כמות בשורה ${i + 1}`} inputMode="numeric" placeholder="כמות" value={line.quantity} onChange={(e) => form.setLine(i, { quantity: e.target.value })} />
          <input aria-label={`מחיר ליחידה בשורה ${i + 1}`} inputMode="decimal" placeholder="מחיר (אם שונה)" value={line.overridePrice} onChange={(e) => form.setLine(i, { overridePrice: e.target.value })} />
          {lines.length > 1 && <button type="button" className="link" onClick={() => form.removeLine(i)}>הסר</button>}
        </div>
      ))}
      <button type="button" className="secondary" onClick={form.addLine}>+ הוסף שורה</button>
      <p className="sale-total">סה"כ: <strong>{formatMoney(saleTotal(lines, rows))}</strong></p>
      {form.errors.length > 0 && <ul className="errors" role="alert">{form.errors.map((message) => <li key={message}>{message}</li>)}</ul>}
      <button type="submit" className="primary" disabled={form.saving}>{form.saving ? 'שומר...' : form.mode === SaleMode.PreOrder ? 'שמור הזמנה' : 'שמור מכירה'}</button>
    </form>
  );
}
