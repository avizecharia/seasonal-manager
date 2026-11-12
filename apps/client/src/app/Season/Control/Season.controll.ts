import { FormEvent, useEffect, useState } from 'react';
import { Season } from '@seasonal-manager/shared-types';
import { NewSeasonForm, emptyNewSeasonForm, loadSeason, newSeasonErrors, saveSeason } from '../Helpers/Season.helpers';
import { createSeasonWithCategory, fetchSeasons } from '../Service/Season.servise';
import { ApiError } from '@seasonal-manager/client-utils';
import { useAsync } from '@seasonal-manager/client-utils';

export function useSeasonSession() {
  const [season, setSeason] = useState<Season | null>(loadSeason);
  const choose = (s: Season | null) => {
    setSeason(s);
    saveSeason(s);
  };
  useEffect(() => {
    if (!loadSeason()) return;
    fetchSeasons().then((seasons) => {
      setSeason((current) => {
        if (current && seasons.some((s) => s.id === current.id)) return current;
        saveSeason(null);
        return null;
      });
    }, () => {});
  }, []);
  return { season, choose };
}

export function useSeasons(reloadKey = 0) {
  return useAsync(fetchSeasons, [reloadKey]);
}

export function useNewSeasonForm(onCreated: (season: Season) => void) {
  const [values, setValues] = useState<NewSeasonForm>(emptyNewSeasonForm);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const setField = (field: keyof NewSeasonForm, value: string) => setValues((current) => ({ ...current, [field]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const problems = newSeasonErrors(values);
    if (problems.length) return setErrors(problems);
    setErrors([]);
    setSaving(true);
    try {
      onCreated(await createSeasonWithCategory(values));
    } catch (err) {
      setErrors(err instanceof ApiError && err.errors.length ? err.errors : [(err as Error).message || 'שגיאה בשמירה']);
    } finally {
      setSaving(false);
    }
  }

  return { values, errors, saving, setField, submit };
}

