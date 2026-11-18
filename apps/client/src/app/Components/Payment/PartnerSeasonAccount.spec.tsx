import { render, screen } from '@testing-library/react';
import { PartnerSeasonAccount } from './PartnerSeasonAccount';

const account = {
  balance: 0,
  seasons: [],
};
const mockAccount = (body: unknown, status = 200) => {
  globalThis.fetch = vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
};

describe('PartnerSeasonAccount', () => {
  it('שגיאת טעינה מציגה כפתור נסה שוב מעוצב כמו שאר הכפתורים', async () => {
    mockAccount({ message: 'x' }, 500);
    render(<PartnerSeasonAccount partyId={4} />);
    const retry = await screen.findByRole('button', { name: 'נסה שוב' });
    expect(retry.className).toContain('secondary');
  });

  it('404 מדווח onGone לאימות מחיקה ועדיין מציג נסה שוב עד שהאימות מסתיים', async () => {
    mockAccount({ message: 'x' }, 404);
    const onGone = vi.fn();
    render(<PartnerSeasonAccount partyId={4} onGone={onGone} />);
    await vi.waitFor(() => expect(onGone).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'נסה שוב' })).toBeTruthy();
  });

  it('מציג יתרה מאוזנת כשאין תנועות', async () => {
    mockAccount(account);
    render(<PartnerSeasonAccount partyId={4} />);
    expect(await screen.findByRole('button', { name: /יתרת כל העונות/ })).toBeTruthy();
  });
});
