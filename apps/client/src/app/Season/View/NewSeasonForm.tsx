import { Season } from '@seasonal-manager/shared-types';
import { useNewSeasonForm } from '../Control/Season.controll';

export function NewSeasonForm({ onCreated }: { onCreated: (season: Season) => void }) {
  const { values, errors, saving, setField, submit } = useNewSeasonForm(onCreated);
  return (
    <form className="form" onSubmit={submit} noValidate>
      <h3>עונה חדשה</h3>
      <label>קטגוריה (למשל ארבעת המינים)
        <input value={values.category} onChange={(e) => setField('category', e.target.value)} />
      </label>
      <label>שנה
        <input inputMode="numeric" value={values.year} onChange={(e) => setField('year', e.target.value)} />
      </label>
      <label>תאריך התחלה
        <input type="date" value={values.startDate} onChange={(e) => setField('startDate', e.target.value)} />
      </label>
      <label>תאריך סיום
        <input type="date" value={values.endDate} onChange={(e) => setField('endDate', e.target.value)} />
      </label>
      {errors.length > 0 && <ul className="errors" role="alert">{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
      <button type="submit" className="primary" disabled={saving}>{saving ? 'שומר...' : 'צור עונה'}</button>
    </form>
  );
}
