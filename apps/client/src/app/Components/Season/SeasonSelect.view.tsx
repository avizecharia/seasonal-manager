import { useState } from 'react';
import { Season } from '@seasonal-manager/shared-types';
import { EntityCreateFlow } from '@seasonal-manager/client-utils';
import { SeasonPicker } from './SeasonPicker';
import { NewSeasonForm } from './NewSeasonForm';
import { useSeasons } from '../../Hooks/Season/Season.controll';

export function SeasonSelectView({ onSelect }: { onSelect: (s: Season) => void }) {
  const [reloadKey, setReloadKey] = useState(0);
  const { data: seasons, error } = useSeasons(reloadKey);
  const created = (season?: Season) => {
    setReloadKey((k) => k + 1);
    if (season) onSelect(season);
  };
  return (
    <section>
      <EntityCreateFlow
        heading="בחירת עונה"
        addLabel="+ עונה חדשה"
        modalTitle="עונה חדשה"
        savedNotice="העונה נוצרה בהצלחה"
        onCreated={created}
        renderForm={(onCreated) => <NewSeasonForm onCreated={onCreated} />}
      />
      {seasons && seasons.length > 0 && (
        <>
          <p>בחר עונה כדי להמשיך. כל המסכים יעבדו בתוך העונה שנבחרה.</p>
          <SeasonPicker seasons={seasons} onSelect={onSelect} />
        </>
      )}
      {seasons && seasons.length === 0 && <p>עדיין אין עונות. צור את העונה הראשונה כדי להתחיל.</p>}
      {error && <div className="status error">שגיאה בטעינת העונות</div>}
      {!error && seasons === null && <div className="status">טוען...</div>}
    </section>
  );
}
