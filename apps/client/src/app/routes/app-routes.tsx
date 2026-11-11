import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { Season } from '@seasonal-manager/shared-types';
import { GoodsReceiptForm } from '../components/goods-receipt-form';
import { InventoryPage } from '../views/inventory.view';
import { SeasonSelectView } from '../views/season-select.view';
import { PATHS } from './paths';

/** Route: מחבר כל כתובת לדף שלה. כל הדפים הפנימיים עובדים בתוך העונה הנבחרת. */
export function AppRoutes({ season, onChoose, notice, onSaved }: {
  season: Season | null;
  onChoose: (s: Season) => void;
  notice: string;
  onSaved: (boxes: number) => void;
}) {
  const navigate = useNavigate();
  if (!season) {
    return (
      <Routes>
        <Route path="*" element={<SeasonSelectView onSelect={(s) => { onChoose(s); navigate(PATHS.inventory(s.id)); }} />} />
      </Routes>
    );
  }
  return (
    <>
      {notice && <div className="notice" role="status">{notice}</div>}
      <Routes>
        <Route path={PATHS.seasons} element={<Navigate to={PATHS.inventory(season.id)} replace />} />
        <Route path={PATHS.inventory()} element={<InventoryPage season={season} />} />
        <Route
          path={PATHS.receipt()}
          element={<GoodsReceiptForm season={season} onSaved={(n) => { onSaved(n); navigate(PATHS.inventory(season.id)); }} />}
        />
        <Route path="*" element={<Navigate to={PATHS.inventory(season.id)} replace />} />
      </Routes>
    </>
  );
}
