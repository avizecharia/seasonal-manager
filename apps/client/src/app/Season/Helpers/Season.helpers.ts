import { Season } from '@seasonal-manager/shared-types';

const STORAGE_KEY = 'seasonal-manager.season';

export function loadSeason(): Season | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Season) : null;
  } catch {
    return null;
  }
}

export function saveSeason(s: Season | null): void {
  try {
    if (s) localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
  }
}
