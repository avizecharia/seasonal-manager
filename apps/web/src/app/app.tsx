import { useState } from 'react';
import { GoodsReceiptForm } from './goods-receipt-form';
import { InventoryScreen } from './inventory-screen';

type Tab = 'inventory' | 'receipt';

export function App() {
  const [tab, setTab] = useState<Tab>('inventory');
  const [notice, setNotice] = useState('');
  return (
    <>
      <header className="app-header">ניהול עסק - ארבעת המינים, מצות ועוד</header>
      <nav className="tabs">
        <button className={tab === 'inventory' ? 'active' : ''} onClick={() => setTab('inventory')}>מלאי</button>
        <button className={tab === 'receipt' ? 'active' : ''} onClick={() => { setNotice(''); setTab('receipt'); }}>קבלת סחורה</button>
      </nav>
      <main className="container">
        {notice && <div className="notice" role="status">{notice}</div>}
        {tab === 'inventory' ? (
          <InventoryScreen />
        ) : (
          <GoodsReceiptForm
            onSaved={(boxes) => {
              setNotice(`הקבלה נשמרה: נוספו ${boxes} קרטונים למלאי`);
              setTab('inventory');
            }}
          />
        )}
      </main>
    </>
  );
}

export default App;
