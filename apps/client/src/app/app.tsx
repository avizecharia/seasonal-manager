import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Season } from '@seasonal-manager/shared-types';
import { useSeasonSession } from './controllers/season.controller';
import { PATHS } from './routes/paths';
import { AppRoutes } from './routes/app-routes';

export function App() {
  const { season, choose } = useSeasonSession();
  const [notice, setNotice] = useState('');
  const navigate = useNavigate();

  const pick = (s: Season | null) => {
    choose(s);
    setNotice('');
    if (!s) navigate(PATHS.seasons);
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
          <NavLink to={PATHS.inventory(season.id)} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>מלאי</NavLink>
          <NavLink to={PATHS.receipt(season.id)} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>קבלת סחורה</NavLink>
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
