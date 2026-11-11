import { useEffect, useState } from 'react';
import { Season } from '@seasonal-manager/shared-types';
import { fetchSeasons } from './api';

export function SeasonList({ seasons, onSelect }: { seasons: Season[]; onSelect: (s: Season) => void }) {
  return (
    <div className="season-list">
      {seasons.map((s) => (
        <button key={s.id} className="season-card" onClick={() => onSelect(s)}>
          <span className="name">{s.name}</span>
          <span className="dates">{s.startDate} - {s.endDate}</span>
        </button>
      ))}
    </div>
  );
}

export function SeasonSelect({ onSelect }: { onSelect: (s: Season) => void }) {
  const [seasons, setSeasons] = useState<Season[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    fetchSeasons().then(setSeasons).catch(() => setError(true));
  }, []);
  return (
    <section>
      <h2>בחירת עונה</h2>
      <p>בחר עונה כדי להמשיך. כל המסכים יעבדו בתוך העונה שנבחרה.</p>
      {error && <div className="status error">שגיאה בטעינת העונות</div>}
      {!error && seasons === null && <div className="status">טוען...</div>}
      {seasons && <SeasonList seasons={seasons} onSelect={onSelect} />}
    </section>
  );
}
