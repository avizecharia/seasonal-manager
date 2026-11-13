import { fireEvent, render, screen } from '@testing-library/react';
import { SeasonSelectView } from './SeasonSelect.view';

describe('SeasonSelectView', () => {
  it('טופס עונה חדשה סגור כברירת מחדל ונפתח בלחיצה על כפתור', async () => {
    globalThis.fetch = vi.fn(async () => new Response('[]')) as unknown as typeof fetch;
    render(<SeasonSelectView onSelect={vi.fn()} />);
    await screen.findByText(/עדיין אין עונות/);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('צור עונה')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '+ עונה חדשה' }));
    expect(screen.getByRole('dialog', { name: 'עונה חדשה' })).toBeTruthy();
    expect(screen.getByLabelText(/קטגוריה/)).toBeTruthy();
  });
});
