import { useActionAsync as useAsync } from '../../Helpers/Shared/BusinessData.helpers';
import { useBusinessDataRefresh } from '../../Helpers/Shared/BusinessData.helpers';
import { messageOf } from '@seasonal-manager/client-utils';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { Season } from '@seasonal-manager/shared-types';
import { NewSeasonForm, emptyNewSeasonForm, loadSeason, newSeasonErrors, saveSeason } from '../../Helpers/Season/Season.helpers';
import { createSeasonWithCategory, fetchSeasons } from '../../Services/Season/Season.servise';



export function useSeasonSession() {
  const [season, setSeason] = useState<Season | null>(loadSeason);
  const [actionReload,setActionReload]=useState(0);
  useBusinessDataRefresh('action',()=>setActionReload(v=>v+1));
  const choose = (s: Season | null) => {
    setSeason(s);
    saveSeason(s);
  };
  useEffect(() => {
    if (!loadSeason()) return;
    let live = true;
    fetchSeasons().then((seasons) => {
      if (!live) return;
      setSeason((current) => {
        const fresh = current && seasons.find((s) => s.id === current.id);
        if(fresh) { saveSeason(fresh); return fresh; }
        saveSeason(null);
        return null;
      });
    }, () => {});
    return () => { live = false; };
  }, [actionReload]);
  return { season, choose };
}

export function useSeasons(reloadKey = 0) {
  return useAsync(fetchSeasons, [reloadKey]);
}

export function useNewSeasonForm(onCreated: (season: Season) => void) {
  const [values, setValues] = useState<NewSeasonForm>(emptyNewSeasonForm);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);

  const setField = (field: keyof NewSeasonForm, value: string) => setValues((current) => ({ ...current, [field]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;
    const problems = newSeasonErrors(values);
    if (problems.length) return setErrors(problems);
    setErrors([]);
    inFlight.current = true;
    setSaving(true);
    try {
      onCreated(await createSeasonWithCategory(values));
    } catch (err) {
      setErrors(messageOf(err));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return { values, errors, saving, setField, submit };
}
