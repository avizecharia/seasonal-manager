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

export interface NewSeasonForm {
  category: string;
  year: string;
  startDate: string;
  endDate: string;
}

export const emptyNewSeasonForm = (): NewSeasonForm => ({ category: '', year: String(new Date().getFullYear()), startDate: '', endDate: '' });

export function newSeasonErrors(form: NewSeasonForm): string[] {
  const errors: string[] = [];
  if (form.category.trim().length < 2) errors.push('שם הקטגוריה חייב להכיל לפחות 2 תווים');
  if (!/^\d{4}$/.test(form.year)) errors.push('שנה חייבת להיות 4 ספרות');
  if (!form.startDate || !form.endDate) errors.push('יש למלא תאריך התחלה וסיום');
  else if (form.endDate < form.startDate) errors.push('תאריך ההתחלה לא יכול להיות מאוחר מתאריך הסיום');
  return errors;
}
