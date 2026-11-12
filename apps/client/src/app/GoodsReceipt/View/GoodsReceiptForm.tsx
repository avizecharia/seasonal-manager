import { GoodsType, Season } from '@seasonal-manager/shared-types';
import { ComboBox } from '../../Shared/Components/ui/combobox';
import { useGoodsReceiptForm } from '../Control/GoodsReceipt.controll';
import { productLabel } from '../../Product/Helpers/Product.helpers';
import { MissingPrereq } from '../../Shared/Components/MissingPrereq';
import { SUPPLIERS_PATH } from '../../Supplier/Route/Supplier.route';

export function GoodsReceiptForm({ onSaved, season }: { onSaved: (boxes: number) => void; season?: Season }) {
  const { seasons, suppliers, products, lines, errors, saving, loadError, loaded, values, set, setLine, addLine, removeLine, submit } =
    useGoodsReceiptForm(onSaved, season);
  const { seasonId, supplierId, type, percent, unitCost, receivedAt } = values;
  const setSeasonId = set.seasonId, setSupplierId = set.supplierId, setType = set.type, setPercent = set.percent, setUnitCost = set.unitCost, setReceivedAt = set.receivedAt;

  if (loadError) return <div className="status error">שגיאה בטעינת הנתונים</div>;
  if (loaded && suppliers.length === 0)
    return <MissingPrereq text="עוד אין ספקים. כדי לקבל סחורה צריך קודם ספק." linkTo={SUPPLIERS_PATH} linkText="הוסף ספק ראשון" />;

  return (
    <form className="form" onSubmit={submit} noValidate>
      <h2>קבלת סחורה</h2>
      {season ? (
        <p className="season-fixed">עונה: <strong>{season.name}</strong></p>
      ) : (
        <ComboBox
          label="עונה"
          placeholder="הקלד או בחר עונה..."
          items={seasons}
          selectedKey={seasonId}
          getKey={(x) => x.id}
          getLabel={(x) => x.name}
          onSelect={(x) => setSeasonId(String(x.id))}
          onClear={() => setSeasonId('')}
        />
      )}
      <ComboBox
        label="ספק"
        placeholder="הקלד שם או בחר ספק..."
        items={suppliers}
        selectedKey={supplierId}
        getKey={(x) => x.id}
        getLabel={(x) => x.name}
        onSelect={(x) => setSupplierId(String(x.id))}
        onClear={() => setSupplierId('')}
      />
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
          <ComboBox
            ariaLabel={`מוצר בשורה ${i + 1}`}
            placeholder={supplierId ? 'הקלד או בחר מוצר של הספק...' : 'בחר ספק קודם'}
            items={products}
            selectedKey={l.productId}
            getKey={(p) => p.id}
            getLabel={productLabel}
            onSelect={(p) => setLine(i, { productId: String(p.id) })}
            onClear={() => setLine(i, { productId: '' })}
          />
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

