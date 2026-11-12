import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Workspace } from './app';

const season = { id: 1, categoryId: 1, year: 2026, name: 'ארבעת המינים 2026', startDate: '2026-09-01', endDate: '2026-10-10', active: true };

function mount(path: string) {
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL) =>
    new Response(JSON.stringify(String(url).includes('seasons') ? [season] : []))) as unknown as typeof fetch;
  render(<MemoryRouter initialEntries={[path]}><Workspace user={{ id: 1, email: 'a@test.local' }} onSignOut={() => undefined} /></MemoryRouter>);
}

describe('App routing', () => {
  beforeEach(() => localStorage.clear());
  it('בלי עונה נבחרת מציג את מסך בחירת העונה', async () => {
    mount('/');
    expect(await screen.findByText('בחירת עונה')).toBeTruthy();
    expect(await screen.findByRole('combobox')).toBeTruthy();
  });
  it('עם עונה שמורה כתובת הבית מובילה למלאי של העונה', async () => {
    localStorage.setItem('seasonal-manager.season', JSON.stringify(season));
    mount('/');
    expect(await screen.findByText('מלאי - ארבעת המינים 2026')).toBeTruthy();
  });
  it('עונה שמורה שלא קיימת אצל המשתמש מתנקה ומוצג מסך בחירת עונה', async () => {
    localStorage.setItem('seasonal-manager.season', JSON.stringify({ ...season, id: 999, name: 'ארבעת המינים 2025' }));
    mount('/');
    expect(await screen.findByText('בחירת עונה')).toBeTruthy();
    expect(screen.queryByText('ארבעת המינים 2025')).toBeNull();
    expect(localStorage.getItem('seasonal-manager.season')).toBeNull();
  });
});

