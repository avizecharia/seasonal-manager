import { render, screen, fireEvent } from '@testing-library/react';
import { Column, DataTable } from './data-table';

interface Row { id: number; name: string; qty: number }
const cols: Column<Row>[] = [
  { key: 'name', header: 'שם', primary: true, sortValue: (r) => r.name, render: (r) => r.name },
  { key: 'qty', header: 'כמות', sortValue: (r) => r.qty, render: (r) => r.qty },
];
const rows: Row[] = [{ id: 1, name: 'ב', qty: 5 }, { id: 2, name: 'א', qty: 9 }];

describe('DataTable', () => {
  it('מציג הודעה כשאין שורות', () => {
    render(<DataTable columns={cols} rows={[]} rowKey={(r: Row) => r.id} emptyText="ריק" />);
    expect(screen.getByText('ריק')).toBeTruthy();
  });
  it('ממיין לפי עמודה בלחיצה על הכותרת', () => {
    render(<DataTable columns={cols} rows={rows} rowKey={(r) => r.id} emptyText="ריק" />);
    const firstCell = () => document.querySelectorAll('tbody tr')[0].querySelector('td')?.textContent;
    expect(firstCell()).toBe('ב');
    fireEvent.click(screen.getByRole('button', { name: 'שם' }));
    expect(firstCell()).toBe('א');
    fireEvent.click(screen.getByRole('button', { name: /שם/ }));
    expect(firstCell()).toBe('ב');
  });
});
