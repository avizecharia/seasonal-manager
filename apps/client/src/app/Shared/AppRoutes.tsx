import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Season } from '@seasonal-manager/shared-types';
import { AlertsBanner } from '../Components/Shared/AlertsBanner';
import { SeasonSelectView } from '../Components/Season/SeasonSelect.view';
import { HistorySeasonsPage } from '../Components/History/HistorySeasonsPage';
import { HistorySeasonPage } from '../Components/History/HistorySeasonPage';
import { HISTORY_PATH, HISTORY_SEASON_PATH, INVENTORY_PATH, appRoutes } from './routes.config';

export function AppRoutes({ season, onChoose, notice }: {
  season: Season | null;
  onChoose: (s: Season) => void;
  notice: string;
}) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const inHistory = pathname.includes('/history');
  if (!season) {
    return (
      <Routes>
        <Route path="*" element={<SeasonSelectView onSelect={(s) => { onChoose(s); navigate(INVENTORY_PATH(s.id)); }} />} />
      </Routes>
    );
  }
  return (
    <>
      {!inHistory && <AlertsBanner seasonId={season.id} />}
      {notice && <div className="notice" role="status">{notice}</div>}
      <Routes>
        <Route path={HISTORY_PATH()} element={<HistorySeasonsPage season={season} />} />
        <Route path={`${HISTORY_SEASON_PATH()}/*`} element={<HistorySeasonPage current={season} />} />
        {appRoutes.map((r) => {
          if ('redirect' in r) {
            return <Route key={r.path} path={r.path} element={<Navigate to={r.redirect(season.id)} replace />} />;
          }
          const element = r.withSeason ? <r.page season={season} /> : <r.page />;
          return <Route key={r.path} path={r.path} element={element} />;
        })}
        <Route path="*" element={<Navigate to={INVENTORY_PATH(season.id)} replace />} />
      </Routes>
    </>
  );
}
