import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ClosingPage } from './ClosingPage';

const season = { id: 2, name: 'מצות 2026' } as never;
const proposal = {
  seasonId: 2, seasonName: 'מצות 2026', nextSeasonName: 'מצות 2027', nextSeasonExists: false,
  items: [
    { boxId: 1, productName: 'מצה שמורה', supplierName: 'מאפייה', itemCount: 10, goodsType: 'regular', carryOver: true, action: 'keep', lossAmount: 0 },
    { boxId: 2, productName: 'אתרוג', supplierName: 'משה', itemCount: 5, goodsType: 'regular', carryOver: false, action: 'spoil', lossAmount: 400 },
    { boxId: 3, productName: 'הדס', supplierName: 'גליל', itemCount: 20, goodsType: 'consignment', carryOver: false, action: 'discard', lossAmount: 0 },
  ],
};

describe('ClosingPage', () => {
  it('מציג פעולה לכל קרטון, בלי סימון מראש, ושולח רק מה שסומן', async () => {
    const posts: unknown[] = [];
    globalThis.fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body))); return new Response(JSON.stringify({ kept: 1, spoiled: 0, discarded: 0, spoilageLoss: 0, nextSeasonName: 'מצות 2027' }), { status: 201 }); }
      return new Response(JSON.stringify(proposal));
    }) as unknown as typeof fetch;
    render(<ClosingPage season={season} />);
    expect(await screen.findByText(/נשמר לעונה הבאה/)).toBeTruthy();
    expect(screen.getByText(/התקלקל - הפסד/)).toBeTruthy();
    expect(screen.getByText(/קונסיגנציה - נזרק/)).toBeTruthy();
    expect(screen.getByText(/סופית ולא ניתן לבטל אותה/)).toBeTruthy();
    const approveButton = screen.getByText('אשר סגירה (0)') as HTMLButtonElement;
    expect(approveButton.disabled).toBe(true);
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    fireEvent.click(screen.getByText('אשר סגירה (1)'));
    await waitFor(() => expect(posts).toEqual([{ seasonId: 2, boxIds: [1] }]));
    expect(await screen.findByText(/הסגירה בוצעה: 1 נשמרו/)).toBeTruthy();
  });

  it('בלי מלאי פתוח מוצגת הודעה', async () => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ ...proposal, items: [] }))) as unknown as typeof fetch;
    render(<ClosingPage season={season} />);
    expect(await screen.findByText('אין מלאי פתוח לסגירה בעונה הזו')).toBeTruthy();
  });
});
