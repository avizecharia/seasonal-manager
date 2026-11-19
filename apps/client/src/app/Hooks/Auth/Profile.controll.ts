import { FormEvent, useRef, useState } from 'react';
import { AuthUser, normalizeProfileInput, updateProfileSchema } from '@seasonal-manager/shared-types';
import { saveProfile, fetchMe } from '../../Services/Auth/Auth.servise';

export function useProfileForm(user: AuthUser, onSaved: (user: AuthUser) => void) {
  const [name, setName] = useState(user.name ?? '');
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const guard = useRef(false);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (guard.current || uncertain) return;
    const result = updateProfileSchema.validate(normalizeProfileInput({ name }), { convert: false, stripUnknown: false });
    if (result.error) { setError('יש להזין שם באורך 1 עד 100 תווים, ללא תווי בקרה'); return; }
    guard.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const saved = await saveProfile(result.value.name);
      onSaved(saved); setName(saved.name ?? ''); setNotice('השם נשמר');
    } catch (e) {
      setError((e as Error).message || 'שמירת השם נכשלה'); setUncertain(true);
    } finally { guard.current = false; setBusy(false); }
  }
  async function refresh() {
    if (guard.current) return;
    guard.current = true; setBusy(true); setError('');
    try { const fresh = await fetchMe(); if (!fresh) throw new Error('פרטי המשתמש אינם זמינים'); onSaved(fresh); setName(fresh.name ?? ''); setUncertain(false); setNotice('הפרטים רועננו'); }
    catch { setError('רענון הפרטים נכשל. נסו שוב'); }
    finally { guard.current = false; setBusy(false); }
  }
  return { name, setName, busy, uncertain, error, notice, setNotice, save, refresh };
}
