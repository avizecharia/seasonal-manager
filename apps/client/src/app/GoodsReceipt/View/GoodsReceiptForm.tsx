import { Season } from '@seasonal-manager/shared-types';
import { ComboBox } from '../../Shared/Components/ui/combobox';
import { useGoodsReceiptForm } from '../Control/GoodsReceipt.controll';
import { productLabel } from '../../Product/Helpers/Product.helpers';
import { purchaseLabel } from '../../Purchase/Helpers/Purchase.helpers';
import { MissingPrereq } from '../../Shared/Components/MissingPrereq';
import { PURCHASES_PATH } from '../Route/GoodsReceipt.route';

export function GoodsReceiptForm({ onSaved, season }: { onSaved: (boxes: number) => void; season?: Season }) {
  const { seasons, purchases, purchasesLoaded, selectedPurchase, isConsignment, products, lines, errors, lineError, saving, loadError, loaded, values, set, setLine, addLine, removeLine, submit } =
    useGoodsReceiptForm(onSaved, season);
  const { seasonId, purchaseId, unitCost, receivedAt } = values;
  const setSeasonId = set.seasonId, setPurchaseId = set.purchaseId, setUnitCost = set.unitCost, setReceivedAt = set.receivedAt;

  if (loadError) return <div className="status error">שגיאה בטעינת הנתונים</div>;
  if (purchasesLoaded && purchases.length === 0)
    return <MissingPrereq text="אין רכישה פעילה בעונה הזו. כדי לקבל סחורה צריך קודם רכישה פעילה." linkTo={season ? PURCHASES_PATH(season.id) : '/'} linkText="למסך הרכישות" />;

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
        label="רכישה"
        placeholder="בחר רכישה פעילה..."
        items={purchases}
        selectedKey={purchaseId}
        getKey={(p) => p.id}
        getLabel={purchaseLabel}
        onSelect={(p) => setPurchaseId(String(p.id))}
        onClear={() => setPurchaseId('')}
      />
      {selectedPurchase && !isConsignment && (
        <label>מחיר קנייה ליחידה (₪)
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
            key={l.resetTick ?? 0}
            ariaLabel={`מוצר בשורה ${i + 1}`}
            placeholder={purchaseId ? 'הקלד או בחר מוצר של הספק...' : 'בחר רכישה קודם'}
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

      {(errors.length > 0 || lineError) && (
        <ul className="errors" role="alert">
          {lineError && <li>{lineError}</li>}
          {errors.map((er, i) => <li key={i}>{er}</li>)}
        </ul>
      )}
      <button type="submit" className="primary" disabled={saving}>{saving ? 'שומר...' : 'שמור קבלה'}</button>
    </form>
  );
}
