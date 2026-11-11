import { useEffect, useState } from 'react';
import { Season } from '@seasonal-manager/shared-types';
import { fetchSeasons } from './api';

export function SeasonPicker({ seasons, onSelect }: { seasons: Season[]; onSelect: (s: Season) => void }) {
  return (
    <label className="season-picker">
      עונה
      <select
        defaultValue=""
        onChange={(e) => {
          const chosen = seasons.find((s) => s.id === Number(e.target.value));
          if (chosen) onSelect(chosen);
        }}
      >
        <option value="" disabled>בחר עונה...</option>
        {seasons.map((s) => (
          <option key={s.id} value={s.id}>{s.name}</option>
        ))}
      </select>
    </label>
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
      {seasons && <SeasonPicker seasons={seasons} onSelect={onSelect} />}
    </section>
  );
}
