import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Season } from '@seasonal-manager/shared-types';
import { useSeasonSession } from './Season/Control/Season.controll';
import { CUSTOMERS_PATH } from './Customer/Route/Customer.route';
import { GOODS_RECEIPT_PATH } from './GoodsReceipt/Route/GoodsReceipt.route';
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
          <NavLink to={CUSTOMERS_PATH} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>לקוחות</NavLink>
        </nav>
      )}
      <main className="container">
        <AppRoutes
          season={season}
          onChoose={pick}
          notice={notice}
          onSaved={(boxes) => setNotice(`הקבלה נשמרה: נוספו ${boxes} קרטונים למלאי`)}
        />
      </main>
    </>
  );
}

export default App;
