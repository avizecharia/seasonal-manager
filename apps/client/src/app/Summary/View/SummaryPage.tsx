import { Season } from '@seasonal-manager/shared-types';
import { formatMoney } from '../../Shared/Helpers/Money.helpers';
import { useSummary } from '../Control/Summary.controll';
import { summaryItems } from '../Helpers/Summary.helpers';

export function SummaryPage({ season }: { season: Season }) {
  const { data, error } = useSummary(season.id);
  return (
    <section>
      <h2>סיכום עונה - {season.name}</h2>
      {error && <div className="status error">שגיאה בטעינת הסיכום</div>}
      {!error && data === null && <div className="status">טוען...</div>}
      {data && (
        <div className="summary-grid">
          {summaryItems(data).map((item) => (
            <div key={item.key} className={`summary-card ${item.sign}${item.sign === 'total' && item.amount < 0 ? ' negative' : ''}`}>
              <div className="summary-label">{item.label}</div>
              <div className="summary-amount">{formatMoney(item.amount)}</div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
