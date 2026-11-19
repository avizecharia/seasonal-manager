import { act, render, screen, waitFor } from '@testing-library/react';
import { AlertsBanner } from './AlertsBanner';

describe('AlertsBanner check directions', () => {
  it('shows received and delivered due-check alerts and refreshes on focus', async () => {
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => new Response(JSON.stringify(String(url).includes('due-checks') ? [
      {id:1, direction:'from_customer', partyName:'לקוח צק', customerName:'לקוח צק',amount:10,dueDate: Date.parse('2026-11-16T00:00:00Z'),daysLeft:0},
      {id:2, direction:'to_supplier', partyName:'ספק צק',customerName:'',amount:20,dueDate: Date.parse('2026-11-15T00:00:00Z'),daysLeft:-1},
    ] : [])));
    render(<AlertsBanner seasonId={1}/>);
    expect(await screen.findByText(/צ'ק של לקוח צק/)).toBeTruthy();
    expect(await screen.findByText(/צ'ק שנמסר לספק ספק צק/)).toBeTruthy();
    const before = fetcher.mock.calls.filter(([url])=>String(url).includes('due-checks')).length;
    await act(async()=>window.dispatchEvent(new Event('focus')));
    await waitFor(()=>expect(fetcher.mock.calls.filter(([url])=>String(url).includes('due-checks')).length).toBeGreaterThan(before));
    fetcher.mockRestore();
  });
});
