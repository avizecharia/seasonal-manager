import { useState } from 'react';
import { Season } from '@seasonal-manager/shared-types';
import { loadSeason, saveSeason } from '../helpers/season-storage';
import { fetchSeasons } from '../services/catalog.service';
import { useAsync } from './use-async';

/** Controller: העונה הנבחרת (נשמרת בדפדפן) ורשימת העונות. */
export function useSeasonSession() {
  const [season, setSeason] = useState<Season | null>(loadSeason);
  const choose = (s: Season | null) => {
    setSeason(s);
    saveSeason(s);
  };
  return { season, choose };
}

export const useSeasons = () => useAsync(fetchSeasons, []);
