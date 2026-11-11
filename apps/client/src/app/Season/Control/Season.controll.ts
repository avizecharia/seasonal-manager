import { useState } from 'react';
import { Season } from '@seasonal-manager/shared-types';
import { loadSeason, saveSeason } from '../Helpers/Season.helpers';
import { fetchSeasons } from '../Service/Season.servise';
import { useAsync } from '../../Shared/Helpers/UseAsync';

export function useSeasonSession() {
  const [season, setSeason] = useState<Season | null>(loadSeason);
  const choose = (s: Season | null) => {
    setSeason(s);
    saveSeason(s);
  };
  return { season, choose };
}

export const useSeasons = () => useAsync(fetchSeasons, []);
