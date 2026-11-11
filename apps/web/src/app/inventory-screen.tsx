import { useEffect, useState } from 'react';
import { DataTable, Column } from './ui/data-table';
import { GOODS_TYPE_LABELS, GoodsType, InventoryRow, Season } from '@seasonal-manager/shared-types';

export function GoodsBadge({ type }: { type: GoodsType }) {
  return (
    <span className={`badge ${type === GoodsType.Consignment ? 'consignment' : ''}`}>
      {GOODS_TYPE_LABELS[type]}
    </span>
  );
}

const inventoryColumns: Column<InventoryRow>[] = [
  {
    key: 'product',
    header: 'מוצר',
    primary: true,
    sortValue: (r) => r.productName,
    render: (r) => r.productName,
  },
  { key: 'grade', header: 'דרגה', sortValue: (r) => r.gradeLabel ?? '', render: (r) => r.gradeLabel ?? '-' },
  { key: 'count', header: 'כמות בקרטון', sortValue: (r) => r.itemCount, render: (r) => r.itemCount },
  { key: 'type', header: 'סוג סחורה', badge: true, render: (r) => <GoodsBadge type={r.goodsType} /> },
  { key: 'supplier', header: 'ספק', sortValue: (r) => r.supplierName, render: (r) => r.supplierName },
];

export function InventoryView({ rows }: { rows: InventoryRow[] }) {
  return <DataTable columns={inventoryColumns} rows={rows} rowKey={(r) => r.boxId} emptyText="אין מלאי בעונה הזו" />;
}

export function InventoryScreen({ season }: { season: Season }) {
  const [rows, setRows] = useState<InventoryRow[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    setRows(null);
    setError(false);
    fetch(`/api/inventory?seasonId=${season.id}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then(setRows)
      .catch(() => setError(true));
  }, [season.id]);

  return (
    <section>
      <h2>מלאי - {season.name}</h2>
      {error && <div className="status error">שגיאה בטעינת המלאי</div>}
      {!error && rows === null && <div className="status">טוען...</div>}
      {rows && <InventoryView rows={rows} />}
    </section>
  );
}
