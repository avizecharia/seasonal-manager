import { render, screen } from '@testing-library/react';
import { GoodsType, InventoryRow } from '@seasonal-manager/shared-types';
import { InventoryView } from './inventory-screen';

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
import { SeasonPicker } from './season-select';
describe('SeasonPicker', () => {
  it('מציג עונות בתפריט נפתח וקורא ל-onSelect בבחירה', () => {
    const season = { id: 7, categoryId: 1, year: 2026, name: 'מצות 2026', startDate: '2026-02-15', endDate: '2026-04-05', active: true };
    const onSelect = vi.fn();
    render(<SeasonPicker seasons={[season]} onSelect={onSelect} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '7' } });
    expect(onSelect).toHaveBeenCalledWith(season);
  });
});
