import { Fragment, useRef, useState } from 'react';
import {
  GoodsType, PurchaseLineRecord, PurchaseLineStatus, PurchaseRecord, PurchaseStatus,
  PURCHASE_LINE_STATUS_LABELS, PURCHASE_STATUS_LABELS,
} from '@seasonal-manager/shared-types';
import { ComboBox, ConfirmDialog, EntityDetailsFlow, messageOf, TrashIcon } from '@seasonal-manager/client-utils';
import { productLabel } from '../../../Product/Helpers/Product.helpers';
import { purchaseCostLabel } from '../Helpers/Purchase.helpers';
import { ApiError } from '@seasonal-manager/client-utils';
import { usePurchases } from '../Control/Purchase.controll';
import { PURCHASE_DOC_PATH } from '../Route/Purchase.route';
import { Link } from 'react-router-dom';
import { Product } from '@seasonal-manager/shared-types';
import { fetchProducts } from '../../../Product/Service/Product.servise';
import { savePurchaseNotes } from '../Service/Purchase.servise';

/** Status text for a purchase line. A partly arrived line says what is still waiting. The rest is called "won't arrive" only when the user explicitly closed it; older partial rows never recorded that. */
export function lineStatusText(l: PurchaseLineRecord): string {
  const arrived = l.arrivedBoxCount;
  if (l.status === PurchaseLineStatus.Pending && arrived > 0) return `הגיעו ${arrived}/${l.boxCount}, ממתינים ${l.boxCount - arrived}`;
  if (l.status === PurchaseLineStatus.Arrived) {
    const base = `${PURCHASE_LINE_STATUS_LABELS[l.status]} (${arrived}/${l.boxCount})`;
    if (arrived >= l.boxCount) return base;
    return l.remainderClosedAt ? `${base} - השאר סומן שלא יגיע` : `${base} - מצב היתרה לא תועד`;
  }
  return PURCHASE_LINE_STATUS_LABELS[l.status];
}


function LinesPanel({ purchase, actions, products, onError, onDone }: {
  purchase: PurchaseRecord;
  products: Product[];
  actions: ReturnType<typeof usePurchases>;
  onError: (message: string) => void;
  onDone: (message: string) => void;
}) {
  const [qty, setQty] = useState<Record<number, string>>({});
  const [line, setLine] = useState({ productId: '', boxCount: '', itemsPerBox: '', unitCost: '' });
  const regular = purchase.type === GoodsType.Regular;
  const [undoing, setUndoing] = useState<PurchaseLineRecord | null>(null);
  const [undoError, setUndoError] = useState('');
  const [undoBusy, setUndoBusy] = useState(false);

  const confirmUndo = async () => {
    if (!undoing) return;
    setUndoBusy(true);
    setUndoError('');
    try {
      await actions.undoArrival(purchase.id, undoing.id);
      onDone('ההגעה בוטלה והקרטונים הוצאו מהמלאי');
      setUndoing(null);
    } catch (err) {
      setUndoError(messageOf(err).join(' '));
    }
    setUndoBusy(false);
  };
  const undoInfo = (l: PurchaseLineRecord) => [
    `${l.arrivedBoxCount} קרטונים של ${l.productName} יוצאו מהמלאי והשורה תחזור להמתנה להגעה.`,
    regular ? 'חוב הספק יקטן בהתאם לסחורה שבוטלה.' : 'יתרת הקונסיגנציה מול הספק תקטן בהתאם.',
    'אם הקרטונים כבר שויכו להזמנה או מכירה, הפעולה תיחסם ותוצג ההזמנה.',
  ];

  // One line action at a time: a second click while a request is running is ignored (a double tap must not arrive the quantity twice).
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<unknown>, message?: (result: unknown) => string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const result = await action();
      if (message) onDone(message(result));
    } catch (err) {
      onError(err instanceof ApiError && err.errors.length ? err.errors.join(', ') : (err as Error).message);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const arrive = (l: PurchaseLineRecord) =>
    run(() => actions.arriveLine(purchase.id, l.id, Number(qty[l.id] ?? l.boxCount - l.arrivedBoxCount)),
      (r) => `נוספו ${(r as { boxesCreated: number }).boxesCreated} קרטונים למלאי`);

  const addLine = () => {
    if (!line.productId || !line.boxCount || !line.itemsPerBox || (regular && !line.unitCost)) return;
    run(() => actions.addLine(purchase.id, {
      productId: Number(line.productId),
      boxCount: Number(line.boxCount),
      itemsPerBox: Number(line.itemsPerBox),
      ...(regular ? { unitCost: Number(line.unitCost) } : {}),
    })).then(() => setLine({ productId: '', boxCount: '', itemsPerBox: '', unitCost: '' }));
  };

  return (
    <div className="line-items">
      {purchase.lines.length > 0 && (
        <div className="purchase-line-cards">
          {purchase.lines.map((l) => (
            <div key={l.id} className="purchase-line-card">
              <div className="line-title">{l.productName}{l.gradeLabel ? ` ${l.gradeLabel}` : ''}</div>
              <div className="line-meta">{`${l.boxCount} קרטונים · ${l.itemsPerBox} יחידות בקרטון`}{regular && l.unitCost != null ? ` · ₪${l.unitCost} ליחידה` : ''}</div>
              <div className="line-status">{lineStatusText(l)}</div>
              <div className="line-actions-row">
                  {(l.status === PurchaseLineStatus.Arrived || l.arrivedBoxCount > 0) && (
                    <button type="button" className="link" onClick={() => { setUndoError(''); setUndoing(l); }}>בטל הגעה</button>
                  )}
                  {l.status === PurchaseLineStatus.Pending && purchase.status === PurchaseStatus.Active && (
                    <span className="line-actions">
                      <input
                        aria-label={`כמות שהגיעה עבור ${l.productName}`}
                        inputMode="numeric"
                        value={qty[l.id] ?? String(l.boxCount - l.arrivedBoxCount)}
                        onChange={(e) => setQty((q) => ({ ...q, [l.id]: e.target.value }))}
                        style={{ width: '4rem' }}
                      />
                      <button type="button" className="primary" disabled={busy} onClick={() => arrive(l)}>{busy ? 'מבצע...' : 'הגיע'}</button>
                      <button type="button" className="link" disabled={busy} onClick={() => run(() => actions.markNotArriving(purchase.id, l.id))}>{l.arrivedBoxCount > 0 ? 'השאר לא יגיע' : 'לא יגיע'}</button>
                    </span>
                  )}
                  {l.status === PurchaseLineStatus.Pending && purchase.status === PurchaseStatus.Draft && (
                    <button type="button" className="link icon-action" aria-label="הסר" title="הסר" disabled={busy} onClick={() => run(() => actions.removeLine(purchase.id, l.id))}><TrashIcon /></button>
                  )}
              </div>
            </div>
          ))}
        </div>
      )}
      {undoing && (
        <ConfirmDialog
          title={`ביטול הגעה - ${undoing.productName}`}
          confirmLabel="אישור ביטול הגעה"
          entityName={undoing.productName}
          preview={{ action: 'delete', info: undoInfo(undoing) } as never}
          busy={undoBusy}
          error={undoError}
          onCancel={() => setUndoing(null)}
          onConfirm={confirmUndo}
        />
      )}
      {purchase.status !== PurchaseStatus.Fulfilled && (
        <div className="line">
          <ComboBox
            ariaLabel={`מוצר בשורה חדשה ברכישה ${purchase.id}`}
            placeholder="הוסף מוצר..."
            items={products.filter((p) => !purchase.lines.some((l) => l.productId === p.id))}
            selectedKey={line.productId}
            getKey={(p) => p.id}
            getLabel={productLabel}
            onSelect={(p) => setLine((v) => ({ ...v, productId: String(p.id) }))}
            onClear={() => setLine((v) => ({ ...v, productId: '' }))}
          />
          <input aria-label="קרטונים בשורה חדשה" inputMode="numeric" placeholder="קרטונים" value={line.boxCount} onChange={(e) => setLine((v) => ({ ...v, boxCount: e.target.value }))} />
          <input aria-label="יחידות בקרטון בשורה חדשה" inputMode="numeric" placeholder="יחידות בקרטון" value={line.itemsPerBox} onChange={(e) => setLine((v) => ({ ...v, itemsPerBox: e.target.value }))} />
          {regular && <input aria-label="עלות יחידה בשורה חדשה" inputMode="decimal" placeholder="עלות יחידה (₪)" value={line.unitCost} onChange={(e) => setLine((v) => ({ ...v, unitCost: e.target.value }))} />}
          <button type="button" className="secondary" disabled={busy} onClick={addLine}>{busy ? 'מבצע...' : 'הוסף'}</button>
        </div>
      )}
    </div>
  );
}

export function PurchaseList({ seasonId, actions }: { seasonId: number; actions: ReturnType<typeof usePurchases> }) {
  const { purchases, error, reload } = actions;
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  // One activation at a time: a second tap while the request runs is ignored (it would only come back as a misleading "draft only" error).
  const activatingRef = useRef(false);
  const [activating, setActivating] = useState(false);
  const activate = async (id: number) => {
    if (activatingRef.current) return;
    activatingRef.current = true;
    setActivating(true);
    try {
      await actions.activate(id);
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      activatingRef.current = false;
      setActivating(false);
    }
  };
  const [products, setProducts] = useState<Product[]>([]);
  const [productsState, setProductsState] = useState<'loading' | 'ready' | 'error'>('ready');
  const loadToken = useRef(0);

  if (error) return <div className="status error">{error}</div>;
  if (!purchases) return <div className="status">טוען...</div>;

  const open = purchases.find((p) => p.id === expandedId) ?? null;
  const close = () => { loadToken.current++; setExpandedId(null); };

  const loadProducts = async (supplierId: number) => {
    const token = ++loadToken.current;
    setProductsState('loading');
    try {
      const list = await fetchProducts(seasonId, supplierId);
      if (token !== loadToken.current) return;
      setProducts(list);
      setProductsState('ready');
    } catch {
      if (token === loadToken.current) setProductsState('error');
    }
  };

  const toggle = (purchase: PurchaseRecord) => {
    setMessage('');
    setProducts([]);
    setExpandedId(purchase.id);
    void loadProducts(purchase.supplierId);
  };

  return (
    <>
      {message && !open && <div className="notice" role="status">{message}</div>}
      <table className="table purchases-table">
        <thead>
          <tr><th>ספק</th><th>סוג</th><th>עלות</th><th>שורות</th><th>סטטוס</th><th>פעולות</th></tr>
        </thead>
        <tbody>
          {purchases.map((p) => {
            const resolved = p.lines.filter((l) => l.status !== PurchaseLineStatus.Pending).length;
            return (
              <Fragment key={p.id}>
                <tr onClick={() => toggle(p)}>
                  <td>{p.supplierName}</td>
                  <td>{p.type === GoodsType.Regular ? 'קנייה רגילה' : 'קונסיגנציה'}</td>
                  <td>{purchaseCostLabel(p)}</td>
                  <td>{p.lines.length ? `${resolved}/${p.lines.length}` : '-'}</td>
                  <td>{PURCHASE_STATUS_LABELS[p.status]}</td>
                  <td>
                    <button type="button" className="secondary" aria-haspopup="dialog" onClick={(e) => { e.stopPropagation(); toggle(p); }}>פרטים ומעקב הגעה</button>
                    {p.status === PurchaseStatus.Draft && (
                      <button
                        type="button"
                        className="link"
                        disabled={activating} onClick={(e) => { e.stopPropagation(); activate(p.id); }}
                      >הפעל</button>
                    )}
                    {p.status === PurchaseStatus.Fulfilled && (
                      <Link to={PURCHASE_DOC_PATH(seasonId, p.id)} className="link" onClick={(e) => e.stopPropagation()}>הפק קבלה</Link>
                    )}
                  </td>
                </tr>
              </Fragment>
            );
          })}
          {purchases.length === 0 && <tr><td colSpan={6}>אין רכישות בעונה הזו</td></tr>}
        </tbody>
      </table>
      <div className="cards purchase-cards">
        {purchases.map((p) => (
          <article className="card" key={p.id} onClick={() => toggle(p)}>
            <div className="top"><strong>{p.supplierName}</strong><span className="badge">{PURCHASE_STATUS_LABELS[p.status]}</span></div>
            <div className="row"><span>סוג</span><span>{p.type === GoodsType.Regular ? 'קנייה רגילה' : 'קונסיגנציה'}</span></div>
            <div className="row"><span>עלות</span><span>{purchaseCostLabel(p)}</span></div>
            <div className="row"><span>מוצרים שטופלו</span><span>{p.lines.filter((l) => l.status !== PurchaseLineStatus.Pending).length}/{p.lines.length}</span></div>
            <button type="button" className="secondary" aria-haspopup="dialog" onClick={(e) => { e.stopPropagation(); toggle(p); }}>פרטים ומעקב הגעה</button>
            {p.status === PurchaseStatus.Draft && <button type="button" className="secondary" disabled={activating} onClick={(e) => { e.stopPropagation(); activate(p.id); }}>הפעל</button>}
            {p.status === PurchaseStatus.Fulfilled && <Link to={PURCHASE_DOC_PATH(seasonId, p.id)} className="purchase-doc-link" onClick={(e) => e.stopPropagation()}>הפק קבלה</Link>}
          </article>
        ))}
        {purchases.length === 0 && <div className="status">אין רכישות בעונה הזו</div>}
      </div>
      {open && (
        <EntityDetailsFlow
          title={`פרטים ומעקב הגעה - ${open.supplierName}`}
          onClose={close}
          view={
            <div className="purchase-details">
              {message && <div className="notice" role="status">{message}</div>}
              <div className="row"><span>סוג</span><span>{open.type === GoodsType.Regular ? 'קנייה רגילה' : 'קונסיגנציה'}</span></div>
              <div className="row"><span>עלות</span><span>{purchaseCostLabel(open)}</span></div>
              <div className="row"><span>סטטוס</span><span>{PURCHASE_STATUS_LABELS[open.status]}</span></div>
              {productsState === 'loading' && <div className="status" role="status">טוען מוצרים...</div>}
              {productsState === 'error' && (
                <div className="errors" role="alert">שגיאה בטעינת המוצרים. <button type="button" className="link" onClick={() => loadProducts(open.supplierId)}>נסה שוב</button></div>
              )}
              <LinesPanel purchase={open} actions={actions} products={products} onError={setMessage} onDone={setMessage} />
            </div>
          }
          deleteFlow={{
            entityName: `הרכישה מ"${open.supplierName}"`,
            preview: async () => ({ action: 'delete', info: ['הרכישה ושורותיה יימחקו לצמיתות.', 'רכישה שיש בה סחורה שסומנה כמגיעה לא תימחק. יש לבטל קודם את ההגעה בכל שורה.'] } as never),
            confirm: async () => { await actions.removePurchase(open.id); return { archived: false } as never; },
            onDone: close,
          }}
          notes={{ value: open.notes, save: (notes) => savePurchaseNotes(open.id, notes), onSaved: reload }}
          actions={
            <>
              {open.status === PurchaseStatus.Draft && (
                <button type="button" className="secondary" disabled={activating} onClick={() => activate(open.id)}>הפעל</button>
              )}
              {open.status === PurchaseStatus.Fulfilled && <Link to={PURCHASE_DOC_PATH(seasonId, open.id)} className="secondary" onClick={close}>הפק קבלה</Link>}
            </>
          }
        />
      )}
    </>
  );
}


