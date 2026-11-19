import { useEffect, useRef, useState } from 'react';
import { useReadOnly } from './ReadOnly';
import { messageOf } from '../helpers/Errors';

/**
 * Generic notes block shown inside a record's details popup: read the current note,
 * switch to a textarea to edit, and save through the entity's notes endpoint.
 */
export function NotesSection({ value, save, onSaved }: {
  value: string | null | undefined;
  save: (notes: string | null) => Promise<void>;
  onSaved?: () => void;
}) {
  // Keep the accepted note visible while the parent refreshes its record snapshot.
  const readOnly = useReadOnly();
  const [currentValue, setCurrentValue] = useState(value);
  useEffect(() => setCurrentValue(value), [value]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const [error, setError] = useState('');

  const start = () => {
    setDraft(currentValue ?? '');
    setError('');
    setEditing(true);
  };

  const submit = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError('');
    try {
      const nextValue = draft.trim() || null;
      await save(nextValue);
      setCurrentValue(nextValue);
      setEditing(false);
      onSaved?.();
    } catch (err) {
      setError(messageOf(err).join(' '));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="notes-section">
      <div className="notes-head">
        <strong>הערות</strong>
        {!editing && !readOnly && <button type="button" className="secondary" onClick={start}>{currentValue ? 'ערוך הערה' : 'הוסף הערה'}</button>}
      </div>
      {editing ? (
        <>
          <textarea aria-label="הערות" rows={3} maxLength={2000} value={draft} onChange={(e) => setDraft(e.target.value)} />
          {error && <div className="errors" role="alert">{error}</div>}
          <div className="actions">
            <button type="button" className="secondary" onClick={() => setEditing(false)}>ביטול</button>
            <button type="button" className="secondary" disabled={saving} onClick={submit}>{saving ? 'שומר...' : 'שמור הערה'}</button>
          </div>
        </>
      ) : (
        <p className="notes-text">{currentValue || 'אין הערות'}</p>
      )}
    </div>
  );
}
