import { ReactNode, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { AuthUser, Season } from '@seasonal-manager/shared-types';
import { useAuth } from './Auth/Control/Auth.controll';
import { AuthPage } from './Auth/View/AuthPage';
import { saveSeason } from './Season/Helpers/Season.helpers';
import { useSeasonSession } from './Season/Control/Season.controll';
import { ORDERS_PATH, SALES_PATH, SALE_PATH } from './Transactions/Sale/Route/Sale.route';
import { formatMoney } from '@seasonal-manager/client-utils';
import { CUSTOMERS_PATH } from './Partners/Customer/Route/Customer.route';
import { CLOSING_PATH } from './Closing/Route/Closing.route';
import { SUMMARY_PATH } from './Summary/Route/Summary.route';
import { EXPENSES_PATH } from './Expense/Route/Expense.route';
import { SUPPLIERS_PATH } from './Partners/Supplier/Route/Supplier.route';
import { PAYMENTS_PATH } from './Payment/Route/Payment.route';
import { PRODUCTS_PATH } from './Product/Route/Product.route';
import { PURCHASES_PATH } from './Transactions/Purchase/Route/Purchase.route';
import { INVENTORY_PATH } from './Inventory/Route/Inventory.route';
import { SEASON_PATH } from './Season/Route/Season.route';
import { AppRoutes } from './Shared/AppRoutes';
import { downloadBackup } from './Export/Helpers/Export.helpers';

const iconProps = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return <button type="button" className="icon-btn" aria-label={label} data-label={label} onClick={onClick}>{children}</button>;
}

export function Workspace({ user, onSignOut }: { user: AuthUser; onSignOut: () => void }) {
  const { season, choose } = useSeasonSession();
  const [notice, setNotice] = useState('');
  const navigate = useNavigate();

  const pick = (s: Season | null) => {
    choose(s);
    setNotice('');
    if (!s) navigate(SEASON_PATH);
  };

  return (
    <>
      <header className="app-header">
        <span>ניהול עסק</span>
        <span className="current-season">
          {user.email}
          <IconButton label="גיבוי" onClick={() => downloadBackup().catch(() => setNotice('שגיאה בהורדת הגיבוי'))}>
            <svg {...iconProps}><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M4 20h16" /></svg>
          </IconButton>
          <IconButton label="התנתק" onClick={onSignOut}>
            <svg {...iconProps}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg>
          </IconButton>
        </span>
        {season && (
          <span className="current-season">
            {season.name}
            <IconButton label="החלף עונה" onClick={() => pick(null)}>
              <svg {...iconProps}><path d="M17 3l4 4-4 4" /><path d="M3 7h18" /><path d="M7 21l-4-4 4-4" /><path d="M21 17H3" /></svg>
            </IconButton>
          </span>
        )}
      </header>
      {season && (
        <nav className="tabs">
          <NavLink to={INVENTORY_PATH(season.id)} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>מלאי</NavLink>
          <NavLink to={SALE_PATH(season.id)} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>מכירה</NavLink>
          <NavLink to={ORDERS_PATH(season.id)} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>הזמנות</NavLink>
          <NavLink to={SALES_PATH(season.id)} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>מכירות</NavLink>
          <NavLink to={PURCHASES_PATH(season.id)} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>רכישות</NavLink>
          <NavLink to={PRODUCTS_PATH(season.id)} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>מוצרים</NavLink>
          <NavLink to={CLOSING_PATH(season.id)} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>סגירת עונה</NavLink>
          <NavLink to={SUMMARY_PATH(season.id)} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>סיכום</NavLink>
          <NavLink to={EXPENSES_PATH(season.id)} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>הוצאות</NavLink>
          <NavLink to={SUPPLIERS_PATH} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>ספקים</NavLink>
          <NavLink to={PAYMENTS_PATH} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>תשלומים</NavLink>
          <NavLink to={CUSTOMERS_PATH} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>לקוחות</NavLink>
        </nav>
      )}
      <main className="container">
        <AppRoutes
          season={season}
          onChoose={pick}
          notice={notice}
          onSaleSaved={(total) => setNotice(`נשמר, סה"כ ${formatMoney(total)}`)}
        />
      </main>
    </>
  );
}

export function App() {
  const { user, setUser, signOut } = useAuth();
  if (user === undefined) return <div className="status">טוען...</div>;
  if (user === null) {
    return <AuthPage onAuthenticated={(u) => { saveSeason(null); setUser(u); }} />;
  }
  return <Workspace key={user.id} user={user} onSignOut={() => { saveSeason(null); signOut(); }} />;
}

export default App;


