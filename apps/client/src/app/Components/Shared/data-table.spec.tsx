import { render, screen, fireEvent } from '@testing-library/react';
import { Column, DataTable } from '@seasonal-manager/client-utils';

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

describe('DataTable - אפשרויות נוספות', () => {
  it('חותך טקסט ארוך ומשאיר את המלא ב-title', () => {
    const long = [{ id: 1, name: 'אבגדהוזחטי', qty: 1 }];
    render(<DataTable columns={[{ key: 'n', header: 'שם', truncate: 4, render: (r: Row) => r.name }]} rows={long} rowKey={(r) => r.id} emptyText="ריק" />);
    expect(screen.getAllByTitle('אבגדהוזחטי').length).toBeGreaterThan(0);
  });
  it('לחיצה על שורה קוראת ל-onRowClick', () => {
    const onRowClick = vi.fn();
    render(<DataTable columns={cols} rows={rows} rowKey={(r) => r.id} emptyText="ריק" onRowClick={onRowClick} />);
    fireEvent.click(document.querySelectorAll('tbody tr')[0]);
    expect(onRowClick).toHaveBeenCalledWith(rows[0]);
  });
});
