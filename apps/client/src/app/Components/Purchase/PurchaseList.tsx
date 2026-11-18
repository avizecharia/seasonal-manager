import { PurchaseForm } from './PurchaseForm';
import { Season } from '@seasonal-manager/shared-types';
import { useRef, useState } from 'react';
import {
  GoodsType, PurchaseLineRecord, PurchaseLineStatus, PurchaseRecord, PurchaseStatus,
  PURCHASE_LINE_STATUS_LABELS, PURCHASE_STATUS_LABELS,
} from '@seasonal-manager/shared-types';
import { Column, DataTable, ConfirmDialog, EntityDetailsFlow, HttpStatusError, messageOf, useReadOnly } from '@seasonal-manager/client-utils';
import { purchaseCostLabel } from '../../Helpers/Purchase/Purchase.helpers';
import { ApiError } from '@seasonal-manager/client-utils';
import { usePurchases } from '../../Hooks/Purchase/Purchase.controll';
import { PURCHASE_DOC_PATH } from '../../Shared/routes.config';
import { Link } from 'react-router-dom';
import { Product } from '@seasonal-manager/shared-types';
import { fetchProducts } from '../../Services/Product/Product.servise';
import { fetchPurchaseRecords, removePurchase, savePurchaseNotes } from '../../Services/Purchase/Purchase.servise';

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
  const regular = purchase.type === GoodsType.Regular;
  const [undoing, setUndoing] = useState<PurchaseLineRecord | null>(null);
  const [undoError, setUndoError] = useState('');
  const [undoBusy, setUndoBusy] = useState(false);
  const undoInFlight = useRef(false);

  const confirmUndo = async () => {
    if (!undoing || undoInFlight.current) return;
    undoInFlight.current = true;
    setUndoBusy(true);
    setUndoError('');
    try {
      await actions.undoArrival(purchase.id, undoing.id);
      onDone('ההגעה בוטלה והקרטונים הוצאו מהמלאי');
      setUndoing(null);
    } catch (err) {
      setUndoError(messageOf(err).join(' '));
    }
    undoInFlight.current = false;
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
      if (err instanceof ApiError && err.message.includes('השתנתה')) actions.reload();
      onError(err instanceof ApiError && err.errors.length ? err.errors.join(', ') : (err as Error).message);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const readOnly = useReadOnly();
  const arrive = (l: PurchaseLineRecord) =>
    run(() => actions.arriveLine(purchase.id, l.id, l.boxCount - l.arrivedBoxCount, purchase.revision ?? 0),
      (r) => `נוספו ${(r as { boxesCreated: number }).boxesCreated} קרטונים למלאי`);

  return (
    <div className="line-items">
      {purchase.lines.length > 0 && (
        <div className="purchase-line-cards">
          {purchase.lines.map((l) => (
            <div key={l.id} className="purchase-line-card">
              <div className="line-title">{l.productName}{l.gradeLabel ? ` ${l.gradeLabel}` : ''}</div>
              <div className="line-meta">{`${l.boxCount} קרטונים · ${l.itemsPerBox} יחידות בקרטון`}{regular && l.unitCost != null ? ` · ₪${l.unitCost} ליחידה` : ''}</div>
              <div className="line-status">{lineStatusText(l)}</div>
              <div className="line-actions-row" hidden={readOnly}>
                  {(l.status === PurchaseLineStatus.Arrived || l.arrivedBoxCount > 0) && (
                    <button type="button" className="link" onClick={() => { setUndoError(''); setUndoing(l); }}>בטל הגעה</button>
                  )}
                  {l.status === PurchaseLineStatus.Pending && purchase.status === PurchaseStatus.Active && (
                    <span className="line-actions">
                      <span>{l.boxCount - l.arrivedBoxCount} קרטונים לקליטה. לתיקון הכמות יש לערוך לפני הקליטה.</span>
                      <button type="button" className="primary" disabled={busy} onClick={() => arrive(l)}>{busy ? 'מבצע...' : 'הגיע'}</button>
                      {l.arrivedBoxCount > 0 && <button type="button" className="link" disabled={busy} onClick={() => run(() => actions.markNotArriving(purchase.id, l.id))}>השאר לא יגיע</button>}
                    </span>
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

    </div>
  );
}

export function PurchaseList({ seasonId, actions, season }: { seasonId: number; actions: ReturnType<typeof usePurchases>; season?: Season }) {
  const { purchases, error, refreshError, reload } = actions;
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

  if (error && !purchases) return <div className="status error" role="alert">שגיאה בטעינת הרכישות <button type="button" className="secondary" onClick={reload}>נסה שוב</button></div>;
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
      {refreshError && <div className="notice" role="status">הרשימה לא התרעננה - מוצגים הנתונים האחרונים <button type="button" className="link" onClick={reload}>נסה שוב</button></div>}
      <DataTable rows={purchases} rowKey={(p) => p.id} emptyText="אין רכישות בעונה הזו" onRowClick={toggle} columns={[
        {key:'supplier',header:'ספק',primary:true,render:(p)=>p.supplierName},
        {key:'type',header:'סוג',render:(p)=>p.type===GoodsType.Regular?'קנייה רגילה':'קונסיגנציה'},
        {key:'cost',header:'עלות',render:purchaseCostLabel},
        {key:'lines',header:'מוצרים שטופלו',render:(p)=>`${p.lines.filter(l=>l.status!==PurchaseLineStatus.Pending).length}/${p.lines.length}`},
        {key:'status',header:'סטטוס',badge:true,render:(p)=><span className="badge">{PURCHASE_STATUS_LABELS[p.status]}</span>},
        {key:'actions',header:'פעולות',render:(p)=><>
          <button type="button" className="secondary" aria-haspopup="dialog" onClick={(e)=>{e.stopPropagation();toggle(p);}}>פרטים ומעקב הגעה</button>
          {p.status===PurchaseStatus.Draft&&<button type="button" className="link" disabled={activating} onClick={(e)=>{e.stopPropagation();activate(p.id);}}>הפעל</button>}
          {p.status===PurchaseStatus.Fulfilled&&<Link to={PURCHASE_DOC_PATH(seasonId,p.id)} className="purchase-doc-link" onClick={(e)=>e.stopPropagation()}>הפק קבלה</Link>}
        </>},
      ] satisfies Column<PurchaseRecord>[]} />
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
          edit={season && open.status !== PurchaseStatus.Fulfilled && open.lines.every((l) => l.arrivedBoxCount === 0) ? () => <PurchaseForm season={season} purchase={open} onCreated={() => { reload(); close(); }} /> : undefined}
          deleteFlow={{
            entityName: `הרכישה מ"${open.supplierName}"`,
            preview: async () => ({ action: 'delete', info: ['הרכישה ושורותיה יימחקו לצמיתות.', 'רכישה שיש בה סחורה שסומנה כמגיעה לא תימחק. יש לבטל קודם את ההגעה בכל שורה.'] } as never),
            // Static preview cannot 404, so after a dropped connection the probe checks the record itself.
            probe: async () => {
              const rows = await fetchPurchaseRecords(seasonId);
              if (!rows.some((r) => r.id === open.id)) throw new HttpStatusError(404);
            },
            confirm: async () => { await removePurchase(open.id); return { archived: false } as never; },
            // The confirmed removal is local at once - it does not depend on the background reload succeeding.
            onDone: () => { close(); actions.update((list) => list?.filter((p) => p.id !== open.id) ?? list); reload(); },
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

