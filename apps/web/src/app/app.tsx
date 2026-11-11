import { useState } from 'react';
import { Season } from '@seasonal-manager/shared-types';
import { GoodsReceiptForm } from './goods-receipt-form';
import { InventoryScreen } from './inventory-screen';
import { SeasonSelect } from './season-select';

type Tab = 'inventory' | 'receipt';
const STORAGE_KEY = 'seasonal-manager.season';

function loadSeason(): Season | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Season) : null;
  } catch {
    return null;
  }
}

export function App() {
  const [season, setSeason] = useState<Season | null>(loadSeason);
  const [tab, setTab] = useState<Tab>('inventory');
  const [notice, setNotice] = useState('');

  const choose = (s: Season | null) => {
    setSeason(s);
    setTab('inventory');
    setNotice('');
    try {
      if (s) localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      // אחסון לא זמין - ממשיכים בלי שמירה
    }
  };

  return (
    <>
      <header className="app-header">
        <span>ניהול עסק</span>
        {season && (
          <span className="current-season">
            {season.name}
            <button className="link" onClick={() => choose(null)}>החלף עונה</button>
          </span>
        )}
      </header>
      {season && (
        <nav className="tabs">
          <button className={tab === 'inventory' ? 'active' : ''} onClick={() => setTab('inventory')}>מלאי</button>
          <button className={tab === 'receipt' ? 'active' : ''} onClick={() => { setNotice(''); setTab('receipt'); }}>קבלת סחורה</button>
        </nav>
      )}
      <main className="container">
        {!season ? (
          <SeasonSelect onSelect={choose} />
        ) : (
          <>
            {notice && <div className="notice" role="status">{notice}</div>}
            {tab === 'inventory' ? (
              <InventoryScreen season={season} />
            ) : (
              <GoodsReceiptForm
                season={season}
                onSaved={(boxes) => {
                  setNotice(`הקבלה נשמרה: נוספו ${boxes} קרטונים למלאי`);
                  setTab('inventory');
                }}
              />
            )}
          </>
        )}
      </main>
    </>
  );
}

export default App;
