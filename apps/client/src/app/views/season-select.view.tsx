import { Season } from '@seasonal-manager/shared-types';
import { SeasonPicker } from '../components/season-picker';
import { useSeasons } from '../controllers/season.controller';

/** View (דף): בחירת עונה. מחבר בין הבקר לרכיבי התצוגה. */
export function SeasonSelectView({ onSelect }: { onSelect: (s: Season) => void }) {
  const { data: seasons, error } = useSeasons();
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
