import { TransactionSeasonField } from '../Season/TransactionSeasonField';
import { GoodsType, PurchaseRecord, PurchaseStatus, Season } from '@seasonal-manager/shared-types';
import { ComboBox, TrashIcon } from '@seasonal-manager/client-utils';
import { productLabel } from '../../Helpers/Product/Product.helpers';
import { usePurchaseForm } from '../../Hooks/Purchase/Purchase.controll';

export function PurchaseForm({ season, onCreated, purchase }: { season: Season; onCreated: () => void; purchase?: PurchaseRecord }) {
  const { selectedSeasonId, setSeasonId, suppliers, loadError, values, errors, lineError, saving, products, setField, setLine, addLine, removeLine, submit } =
    usePurchaseForm(season, onCreated, purchase);
  if (loadError) return <div className="status error">שגיאה בטעינת הנתונים</div>;

  return (
    <form className="form" onSubmit={submit} noValidate>

      {purchase && <TransactionSeasonField value={selectedSeasonId} onChange={setSeasonId} />}
      <ComboBox
        label="ספק"
        placeholder="הקלד או בחר ספק..."
        items={suppliers ?? []}
        selectedKey={values.supplierId}
        getKey={(s) => s.id}
        getLabel={(s) => s.name}
        onSelect={(s) => setField('supplierId', String(s.id))}
        onClear={() => setField('supplierId', '')}
      />

      <h3>שורות</h3>
      {values.lines.map((l, i) => (
        <div className="line" key={i}>
          <ComboBox
            key={l.resetTick ?? 0}
            ariaLabel={`מוצר בשורה ${i + 1}`}
            placeholder={values.supplierId ? 'הקלד או בחר מוצר של הספק...' : 'בחר ספק קודם'}
            items={products}
            selectedKey={l.productId}
            getKey={(p) => p.id}
            getLabel={productLabel}
            onSelect={(p) => setLine(i, { productId: String(p.id), unitCost: p.purchaseCost != null ? String(p.purchaseCost) : '' })}
            onClear={() => setLine(i, { productId: '' })}
          />
          <label className="cost-field"><span className="cost-label">מספר קרטונים</span>
          <input aria-label={`מספר קרטונים בשורה ${i + 1}`} inputMode="numeric" placeholder="קרטונים" value={l.boxCount} onChange={(e) => setLine(i, { boxCount: e.target.value })} /></label>
          <label className="cost-field"><span className="cost-label">יחידות בקרטון</span>
          <input aria-label={`יחידות בקרטון בשורה ${i + 1}`} inputMode="numeric" placeholder="יחידות בקרטון" value={l.itemsPerBox} onChange={(e) => setLine(i, { itemsPerBox: e.target.value })} /></label>
          {values.type !== GoodsType.Consignment && (
            <>
              <label className="cost-field">
                <span className="cost-label">עלות יחידה (₪)</span>
                <input aria-label={`עלות יחידה בשורה ${i + 1}`} inputMode="decimal" placeholder="עלות יחידה (₪)" value={l.unitCost} onChange={(e) => setLine(i, { unitCost: e.target.value, ...(e.target.value !== '' ? { boxPrice: '' } : {}) })} />
              </label>
              <label className="cost-field">
                <span className="cost-label">או מחיר לארגז (₪)</span>
                <input aria-label={`מחיר לארגז בשורה ${i + 1}`} inputMode="decimal" placeholder="מחיר לארגז (₪)" value={l.boxPrice} onChange={(e) => setLine(i, { boxPrice: e.target.value, ...(e.target.value !== '' ? { unitCost: '' } : {}) })} />
              </label>
            </>
          )}
          {values.lines.length > 1 && <button type="button" className="link icon-action" aria-label="הסר" title="הסר" onClick={() => removeLine(i)}><TrashIcon /></button>}
        </div>
      ))}
      <button type="button" className="secondary" onClick={() => addLine()}>+ הוסף שורה</button>

      <span className="field-label">סוג רכישה</span>
      <div className="type-picker" role="radiogroup" aria-label="סוג רכישה">
        <button type="button" role="radio" aria-checked={values.type === GoodsType.Regular} className={values.type === GoodsType.Regular ? 'active' : ''} onClick={() => setField('type', GoodsType.Regular)}>קנייה רגילה</button>
        <button type="button" role="radio" aria-checked={values.type === GoodsType.Consignment} className={values.type === GoodsType.Consignment ? 'active' : ''} onClick={() => setField('type', GoodsType.Consignment)}>קונסיגנציה</button>
      </div>
      {values.type === GoodsType.Consignment && (
        <label>אחוז קונסיגנציה
          <input inputMode="decimal" placeholder="למשל 0.55" value={values.consignmentPercent} onChange={(e) => setField('consignmentPercent', e.target.value)} />
        </label>
      )}
      <span className="field-label">סטטוס רכישה</span>
      <div className="type-picker" role="radiogroup" aria-label="סטטוס רכישה">
        <button type="button" role="radio" aria-checked={values.status === PurchaseStatus.Draft} className={values.status === PurchaseStatus.Draft ? 'active' : ''} onClick={() => setField('status', PurchaseStatus.Draft)}>טיוטה</button>
        <button type="button" role="radio" aria-checked={values.status === PurchaseStatus.Active} className={values.status === PurchaseStatus.Active ? 'active' : ''} onClick={() => setField('status', PurchaseStatus.Active)}>פעילה</button>
      </div>
      {(errors.length > 0 || lineError) && (
        <ul className="errors" role="alert">
          {lineError && <li>{lineError}</li>}
          {errors.map((er, i) => <li key={i}>{er}</li>)}
        </ul>
      )}
      <button type="submit" className="primary" disabled={saving}>{saving ? 'שומר...' : 'שמור רכישה'}</button>
    </form>
  );
}
