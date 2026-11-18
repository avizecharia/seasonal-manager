import { useEffect, useRef } from 'react';
import { DeleteResult, ProductRow, gradeLabel, speciesLabel } from '@seasonal-manager/shared-types';
import { ActionButton, Column, DataTable, EntityDetailsFlow, confirmGone, formatMoney, useAsync } from '@seasonal-manager/client-utils';
import { ProductBuyer } from '@seasonal-manager/shared-types';
import { fetchProductBuyers, fetchProductDeletePreview, removeProduct, restoreArchivedProduct, saveProductNotes } from '../../Services/Product/Product.servise';
import { ProductEditForm } from './ProductEditForm';

const buyerColumns: Column<ProductBuyer>[] = [
  { key: 'name', header: 'לקוח', primary: true, sortValue: (b) => b.customerName, render: (b) => b.customerName },
  { key: 'boxes', header: 'קרטונים', sortValue: (b) => b.boxes, render: (b) => b.boxes },
  { key: 'quantity', header: 'יחידות', sortValue: (b) => b.quantity, render: (b) => b.quantity },
  { key: 'amount', header: 'סכום', sortValue: (b) => b.amount, render: (b) => formatMoney(b.amount) },
];

/** Unified product popup: all details, season buyers, edit in the same popup, notes, and a confirmed delete-or-archive flow. */
export function ProductDetails({ product, seasonId, onClose, onChanged, onDeleted, onEdited, onGone }: {
  product: ProductRow;
  seasonId: number;
  onClose: () => void;
  onChanged: () => void;
  onDeleted: (result: DeleteResult) => void;
  onEdited?: () => void;
  /** The record was confirmed deleted (e.g. from another tab) - close and refresh instead of showing dead panels. */
  onGone?: () => void;
}) {
  const archived = !!product.archivedAt;
  // A buyers 404 alone does not prove deletion (it can also 404 on a missing season) - probe the product's own endpoint first.
  const handleGone = () => {
    const act = onGone ?? (() => { onChanged(); onClose(); });
    void confirmGone(() => fetchProductDeletePreview(product.id)).then((yes) => { if (yes) act(); });
  };
  const buyers = useAsync(() => fetchProductBuyers(product.id, seasonId), [product.id, seasonId]);
  const reported = useRef(false);
  useEffect(() => {
    if (!buyers.gone) { reported.current = false; return; }
    if (!reported.current) { reported.current = true; handleGone(); }
  }, [buyers.gone, handleGone]);
  const restore = async () => {
    await restoreArchivedProduct(product.id);
    onChanged();
    onClose();
  };
  return (
    <EntityDetailsFlow
      title={`מוצר - ${product.name}`}
      onClose={onClose}
      view={
        <div className="details">
          {archived && <div className="row"><span>סטטוס</span><span className="badge">בארכיון</span></div>}
          <div className="row"><span>ספק</span><span>{product.supplierName}</span></div>
          <div className="row"><span>קטגוריה</span><span>{speciesLabel(product.species) ?? product.species ?? '-'}</span></div>
          <div className="row"><span>דרגה</span><span>{gradeLabel(product.grade) ?? '-'}</span></div>
          <div className="row"><span>עלות קנייה</span><span>{product.purchaseCost == null ? '-' : formatMoney(product.purchaseCost)}</span></div>
          <div className="row"><span>מחיר מכירה</span><span>{formatMoney(product.basePrice)}</span></div>
          <div className="row"><span>עובר לעונה הבא?</span><span>{product.carryOver ? 'כן' : 'לא'}</span></div>
          <h4>מי קנה בעונה הזו</h4>
          {(buyers.error || buyers.gone) && <div className="status error" role="alert">שגיאה בטעינת הקונים <button type="button" className="secondary" onClick={buyers.reload}>נסה שוב</button></div>}
          {!buyers.error && !buyers.gone && !buyers.data && <div className="status">טוען...</div>}
          {buyers.data && (
            <>
              <DataTable columns={buyerColumns} rows={buyers.data.buyers} rowKey={(b) => b.customerId} emptyText="עדיין לא נמכר בעונה הזו" />
              {buyers.data.buyers.length > 0 && <p>סה"כ: <strong>{buyers.data.totalQuantity} יחידות, {formatMoney(buyers.data.totalAmount)}</strong></p>}
            </>
          )}
        </div>
      }
      edit={archived ? undefined : () => <ProductEditForm product={product} onSaved={() => { onEdited?.(); onChanged(); onClose(); }} />}
      deleteFlow={
        archived
          ? undefined
          : {
              entityName: `המוצר "${product.name}"`,
              preview: () => fetchProductDeletePreview(product.id),
              confirm: () => removeProduct(product.id),
              onDone: (result) => { onDeleted(result); onClose(); },
            }
      }
      notes={{ value: product.notes, save: (notes) => saveProductNotes(product.id, notes), onSaved: onChanged }}
      actions={archived ? <ActionButton className="secondary" action={restore} pendingLabel="משחזר..." successMessage="שוחזר מהארכיון">שחזר מהארכיון</ActionButton> : undefined}
    />
  );
}
