import { render, screen } from '@testing-library/react';
import { fireEvent } from '@testing-library/react';
import { SeasonPicker } from './SeasonPicker';
describe('SeasonPicker (combobox)', () => {
  const mk = (id: number, name: string) => ({ id, categoryId: 1, year: 2026, name, startDate: Date.parse('2026-01-01T00:00:00Z'), endDate: Date.parse('2026-02-01T00:00:00Z'), active: true });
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
