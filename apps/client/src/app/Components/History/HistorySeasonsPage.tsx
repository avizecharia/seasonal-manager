import { Link } from 'react-router-dom';
import { Season } from '@seasonal-manager/shared-types';
import { formatDate } from '@seasonal-manager/client-utils';
import { useSeasons } from '../../Hooks/Season/Season.controll';
import { HISTORY_SEASON_PATH } from '../../Shared/routes.config';

/** Previous seasons of the current one: ended before it started (a future season opened early is not "previous"). */
export const previousSeasons = (seasons: Season[], current: Season) =>
  seasons.filter((s) => s.id !== current.id && s.endDate < current.startDate).sort((a, b) => b.endDate - a.endDate);

export function HistorySeasonsPage({ season }: { season: Season }) {
  const { data: seasons, error } = useSeasons();
  const previous = seasons ? previousSeasons(seasons, season) : [];
  return (
    <section className="stack">
      <div className="page-heading"><h2>היסטוריה - עונות קודמות</h2></div>
      {error && <div className="status error">שגיאה בטעינת העונות</div>}
      {!error && !seasons && <div className="status">טוען...</div>}
      {seasons && previous.length === 0 && <div className="status">אין עונות קודמות לעונה הנוכחית</div>}
      {previous.length > 0 && (
        <div className="season-list">
          {previous.map((s) => (
            <Link key={s.id} className="season-card" to={HISTORY_SEASON_PATH(season.id, s.id)}>
              <span>{s.name}</span>
              <span className="dates">{formatDate(s.startDate)} - {formatDate(s.endDate)}</span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
