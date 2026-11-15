import { fireEvent, render, screen } from '@testing-library/react';
import { Filterable, FilterField } from '@seasonal-manager/client-utils';

const rows = [{ name: 'אבי' }, { name: 'דוד' }];
const fields: FilterField<{ name: string }>[] = [{ kind: 'text', key: 'name', label: 'חיפוש', text: (r) => r.name }];

const renderList = () =>
  render(<Filterable rows={rows} fields={fields}>{(shown) => <ul>{shown.map((r) => <li key={r.name}>{r.name}</li>)}</ul>}</Filterable>);

describe('Filterable', () => {
  it('מסנן, מציג הודעה כשאין תוצאות ומאפס', () => {
    renderList();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    fireEvent.change(screen.getByLabelText('חיפוש'), { target: { value: 'דו' } });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('מוצגים 1 מתוך 2')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('חיפוש'), { target: { value: 'xyz' } });
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    expect(screen.getByText(/לא נמצאו תוצאות/)).toBeTruthy();
    fireEvent.click(screen.getAllByText('נקה סינון')[0]);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('בלי שורות לא מציג סרגל סינון', () => {
    render(<Filterable rows={[]} fields={fields}>{() => <div>ריק</div>}</Filterable>);
    expect(screen.queryByLabelText('חיפוש')).toBeNull();
    expect(screen.getByText('ריק')).toBeTruthy();
  });
});
