import { useEffect, useState } from 'react';
import { GOODS_TYPE_LABELS, GoodsType, InventoryRow, Season } from '@seasonal-manager/shared-types';

export function GoodsBadge({ type }: { type: GoodsType }) {
  return (
    <span className={`badge ${type === GoodsType.Consignment ? 'consignment' : ''}`}>
      {GOODS_TYPE_LABELS[type]}
    </span>
  );
}

export function InventoryView({ rows }: { rows: InventoryRow[] }) {
  if (rows.length === 0) return <div className="status">אין מלאי בעונה הנוכחית</div>;
  return (
    <>
      <table>
        <thead>
          <tr><th>מוצר</th><th>דרגה</th><th>כמות בקרטון</th><th>סוג סחורה</th><th>ספק</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.boxId}>
              <td>{r.productName}</td><td>{r.gradeLabel ?? '-'}</td><td>{r.itemCount}</td>
              <td><GoodsBadge type={r.goodsType} /></td><td>{r.supplierName}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="cards">
        {rows.map((r) => (
          <div className="card" key={r.boxId}>
            <div className="top"><span>{r.productName}{r.gradeLabel ? ` - ${r.gradeLabel}` : ''}</span><GoodsBadge type={r.goodsType} /></div>
            <div className="row"><span>כמות בקרטון</span><span>{r.itemCount}</span></div>
            <div className="row"><span>ספק</span><span>{r.supplierName}</span></div>
          </div>
        ))}
      </div>
    </>
  );
}

export function InventoryScreen() {
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [seasonId, setSeasonId] = useState<number | null>(null);
  const [rows, setRows] = useState<InventoryRow[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetch('/api/seasons')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((list: Season[]) => {
        setSeasons(list);
        setSeasonId(list[0]?.id ?? null);
      })
      .catch(() => setError(true));
  }, []);

  useEffect(() => {
    if (seasonId === null) return;
    setRows(null);
    fetch(`/api/inventory?seasonId=${seasonId}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then(setRows)
      .catch(() => setError(true));
  }, [seasonId]);

  return (
    <section>
      <h2>מלאי</h2>
      {seasons.length > 0 && (
        <label className="season-picker">
          עונה:{' '}
          <select value={seasonId ?? ''} onChange={(e) => setSeasonId(Number(e.target.value))}>
            {seasons.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
      )}
      {error && <div className="status error">שגיאה בטעינת המלאי</div>}
      {!error && rows === null && <div className="status">טוען...</div>}
      {rows && <InventoryView rows={rows} />}
    </section>
  );
}
