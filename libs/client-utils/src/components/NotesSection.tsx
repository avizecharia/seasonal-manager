import { useState } from 'react';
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
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const start = () => {
    setDraft(value ?? '');
    setError('');
    setEditing(true);
  };

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      await save(draft.trim() ? draft.trim() : null);
      setEditing(false);
      onSaved?.();
    } catch (err) {
      setError(messageOf(err).join(' '));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="notes-section">
      <div className="notes-head">
        <strong>הערות</strong>
        {!editing && <button type="button" className="secondary" onClick={start}>{value ? 'ערוך הערה' : 'הוסף הערה'}</button>}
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
        <p className="notes-text">{value || 'אין הערות'}</p>
      )}
    </div>
  );
}
