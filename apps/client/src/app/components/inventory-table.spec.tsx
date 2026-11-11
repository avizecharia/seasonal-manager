import { render, screen } from '@testing-library/react';
import { GoodsType, InventoryRow } from '@seasonal-manager/shared-types';
import { InventoryView } from './inventory-table';

const rows: InventoryRow[] = [
  { boxId: 1, productName: 'אתרוג', gradeLabel: 'מהודר', itemCount: 12, goodsType: GoodsType.Consignment, supplierName: 'ספק א' },
];

describe('InventoryView', () => {
  it('מציג מוצר, דרגה, כמות, סוג סחורה וספק', () => {
    render(<InventoryView rows={rows} />);
    expect(screen.getAllByText('קונסיגנציה').length).toBeGreaterThan(0);
    expect(screen.getAllByText('ספק א').length).toBeGreaterThan(0);
    expect(screen.getAllByText('12').length).toBeGreaterThan(0);
  });
  it('מציג הודעה כשאין מלאי', () => {
    render(<InventoryView rows={[]} />);
    expect(screen.getByText('אין מלאי בעונה הזו')).toBeTruthy();
  });
});

import { fireEvent } from '@testing-library/react';
import { SeasonPicker } from './season-picker';
describe('SeasonPicker (combobox)', () => {
  const mk = (id: number, name: string) => ({ id, categoryId: 1, year: 2026, name, startDate: '2026-01-01', endDate: '2026-02-01', active: true });
  const seasons = [mk(1, 'ארבעת המינים 2026'), mk(7, 'מצות 2026')];
  it('מסנן לפי הקלדה ובוחר בלחיצה', () => {
    const onSelect = vi.fn();
    render(<SeasonPicker seasons={seasons} onSelect={onSelect} />);
    const input = screen.getByRole('combobox');
    fireEvent.focus(input);
    expect(screen.getAllByRole('option').length).toBe(2);
    fireEvent.change(input, { target: { value: 'מצו' } });
    expect(screen.getAllByRole('option').length).toBe(1);
    fireEvent.mouseDown(screen.getByRole('option'));
    expect(onSelect).toHaveBeenCalledWith(seasons[1]);
  });
  it('בוחר במקלדת (חץ ו-Enter)', () => {
    const onSelect = vi.fn();
    render(<SeasonPicker seasons={seasons} onSelect={onSelect} />);
    const input = screen.getByRole('combobox');
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith(seasons[1]);
  });
});
