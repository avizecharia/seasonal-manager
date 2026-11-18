import { NavLink, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { ClosingResult, Season } from '@seasonal-manager/shared-types';
import { formatMoney, ReadOnlyProvider, useAsync } from '@seasonal-manager/client-utils';
import { useSeasons } from '../../Hooks/Season/Season.controll';
import { getClosingOutcome } from '../../Services/Closing/Closing.dal';
import { HISTORY_PATH, HISTORY_SEASON_PATH } from '../../Shared/routes.config';
import { previousSeasons } from './HistorySeasonsPage';
import { InventoryPage } from '../Inventory/InventoryPage';
import { OrdersPage } from '../Sale/OrdersPage';
import { PurchasesPage } from '../Purchase/PurchasesPage';
import { ExpensesPage } from '../Expense/ExpensesPage';
import { SummaryPage } from '../Summary/SummaryPage';
import { HistoryPayments } from './HistoryPayments';

/** Closing outcome of a past season, recomputed on the server from current data. */
function ClosingOutcomeView({ seasonId }: { seasonId: number }) {
  const { data: outcome, error } = useAsync<ClosingResult>(() => getClosingOutcome(seasonId), [seasonId]);
  return (
    <section className="stack">
      <div className="page-heading"><h2>תוצאת סגירת העונה</h2></div>
      {error && <div className="status error">שגיאה בטעינת תוצאת הסגירה</div>}
      {!error && !outcome && <div className="status">טוען...</div>}
      {outcome && (
        <>
          <div className="summary-grid">
            <div className="summary-card neutral"><div className="summary-label">הועברו לעונה הבאה</div><div className="summary-amount">{outcome.kept}</div></div>
            <div className="summary-card negative"><div className="summary-label">התקלקלו</div><div className="summary-amount">{outcome.spoiled}</div></div>
            <div className="summary-card negative"><div className="summary-label">הושלכו</div><div className="summary-amount">{outcome.discarded}</div></div>
            <div className="summary-card negative"><div className="summary-label">הפסד קלקול</div><div className="summary-amount">{formatMoney(outcome.spoilageLoss)}</div></div>
          </div>
          <p className="help-text">הסכומים מחושבים מחדש מהנתונים הנוכחיים; אם עלויות נערכו אחרי הסגירה, ההפסד המוצג יכול להשתנות ממה שהוצג בעת הסגירה.</p>
        </>
      )}
    </section>
  );
}

/** Read-only view of a previous season: the same screens with the picked season passed explicitly through every read. */
export function HistorySeasonPage({ current }: { current: Season }) {
  const { pastId } = useParams();
  const { data: seasons, error } = useSeasons();
  const past = seasons?.find((s) => s.id === Number(pastId));
  const isPrevious = past && seasons && previousSeasons(seasons, current).some((s) => s.id === past.id);
  if (error) return <div className="status error">שגיאה בטעינת העונות</div>;
  if (!seasons) return <div className="status">טוען...</div>;
  if (!past || !isPrevious) return <Navigate to={HISTORY_PATH(current.id)} replace />;
  const base = HISTORY_SEASON_PATH(current.id, past.id);
  return (
    <ReadOnlyProvider>
      <div className="notice" role="status">
        צפייה בעונת {past.name} - קריאה בלבד. לקוחות, ספקים ומוצרים מוצגים כפי שהם היום.
      </div>
      <nav className="tabs">
        <NavLink to={`${base}/inventory`} className={({ isActive }) => (isActive ? 'active' : '')}>מלאי</NavLink>
        <NavLink to={`${base}/orders`} className={({ isActive }) => (isActive ? 'active' : '')}>הזמנות</NavLink>
        <NavLink to={`${base}/purchases`} className={({ isActive }) => (isActive ? 'active' : '')}>רכישות</NavLink>
        <NavLink to={`${base}/expenses`} className={({ isActive }) => (isActive ? 'active' : '')}>הוצאות</NavLink>
        <NavLink to={`${base}/summary`} className={({ isActive }) => (isActive ? 'active' : '')}>סיכום</NavLink>
        <NavLink to={`${base}/payments`} className={({ isActive }) => (isActive ? 'active' : '')}>תשלומים</NavLink>
        <NavLink to={`${base}/outcome`} className={({ isActive }) => (isActive ? 'active' : '')}>תוצאת סגירה</NavLink>
      </nav>
      <Routes>
        <Route index element={<Navigate to={`${base}/inventory`} replace />} />
        <Route path="inventory" element={<InventoryPage season={past} />} />
        <Route path="orders" element={<OrdersPage season={past} />} />
        <Route path="purchases" element={<PurchasesPage season={past} />} />
        <Route path="expenses" element={<ExpensesPage season={past} />} />
        <Route path="summary" element={<SummaryPage season={past} />} />
        <Route path="payments" element={<HistoryPayments seasonId={past.id} />} />
        <Route path="outcome" element={<ClosingOutcomeView seasonId={past.id} />} />
        <Route path="*" element={<Navigate to={`${base}/inventory`} replace />} />
      </Routes>
    </ReadOnlyProvider>
  );
}
