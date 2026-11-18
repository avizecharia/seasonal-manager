import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NewSeasonForm } from './NewSeasonForm';
import { newSeasonErrors } from '../../Helpers/Season/Season.helpers';
import { createSeasonWithCategory } from '../../Services/Season/Season.servise';

vi.mock('../../Services/Season/Season.servise', () => ({
  createSeasonWithCategory: vi.fn(),
}));

const rangeError = 'תאריך ההתחלה לא יכול להיות מאוחר מתאריך הסיום';
const input = { category: 'מוצרי בדיקה', year: '2026', startDate: '2026-12-02', endDate: '2026-12-02' };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('new-season date range', () => {
  it('keeps both fields as native date inputs', () => {
    render(<NewSeasonForm onCreated={vi.fn()} />);
    for (const name of ['תאריך התחלה', 'תאריך סיום']) {
      expect((screen.getByLabelText(name) as HTMLInputElement).type).toBe('date');
    }
  });

  it('blocks a reversed range before any category or season request', () => {
    const onCreated = vi.fn();
    render(<NewSeasonForm onCreated={onCreated} />);
    fireEvent.change(screen.getByLabelText(/קטגוריה/), { target: { value: input.category } });
    fireEvent.change(screen.getByLabelText('תאריך התחלה'), { target: { value: input.startDate } });
    fireEvent.change(screen.getByLabelText('תאריך סיום'), { target: { value: '2026-12-01' } });
    fireEvent.submit(screen.getByRole('button', { name: 'צור עונה' }).closest('form')!);
    expect(screen.getByRole('alert').textContent).toBe(rangeError);
    expect(createSeasonWithCategory).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it.each(['2026-12-02', '2026-12-03'])('allows equal or later end date %s', (endDate) => {
    expect(newSeasonErrors({ ...input, endDate })).toEqual([]);
  });

  it('requires both dates', () => {
    expect(newSeasonErrors({ ...input, endDate: '' })).toContain('יש למלא תאריך התחלה וסיום');
  });
});
