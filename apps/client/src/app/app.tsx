import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Season } from '@seasonal-manager/shared-types';
import { useSeasonSession } from './Season/Control/Season.controll';
import { ORDERS_PATH, SALES_PATH, SALE_PATH } from './Sale/Route/Sale.route';
import { formatMoney } from './Shared/Helpers/Money.helpers';
import { CUSTOMERS_PATH } from './Customer/Route/Customer.route';
import { CLOSING_PATH } from './Closing/Route/Closing.route';
import { SUMMARY_PATH } from './Summary/Route/Summary.route';
import { EXPENSES_PATH } from './Expense/Route/Expense.route';
import { SUPPLIERS_PATH } from './Supplier/Route/Supplier.route';
import { PAYMENTS_PATH } from './Payment/Route/Payment.route';
import { PRODUCTS_PATH } from './Product/Route/Product.route';
import { GOODS_RECEIPT_PATH, PURCHASES_PATH } from './GoodsReceipt/Route/GoodsReceipt.route';
import { INVENTORY_PATH } from './Inventory/Route/Inventory.route';
import { SEASON_PATH } from './Season/Route/Season.route';
import { AppRoutes } from './Shared/AppRoutes';

export function App() {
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
        {season && (
          <span className="current-season">
            {season.name}
            <button className="link" onClick={() => pick(null)}>החלף עונה</button>
          </span>
        )}
      </header>
      {season && (
        <nav className="tabs">
          <NavLink to={INVENTORY_PATH(season.id)} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>מלאי</NavLink>
          <NavLink to={GOODS_RECEIPT_PATH(season.id)} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>קבלת סחורה</NavLink>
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
          onSaved={(boxes) => setNotice(`הקבלה נשמרה: נוספו ${boxes} קרטונים למלאי`)}
          onSaleSaved={(total) => setNotice(`נשמר, סה"כ ${formatMoney(total)}`)}
        />
      </main>
    </>
  );
}

export default App;
