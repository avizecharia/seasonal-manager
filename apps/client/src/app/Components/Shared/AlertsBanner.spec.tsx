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

describe('AlertsBanner low-stock alerts', () => {
  it('renders low-stock and sold-out alerts and refetches on ALERTS_CHANGED', async () => {
    const lowRows = [
      { productName: 'עגבניות', speciesLabel: null, gradeLabel: 'א', availableBoxes: 2, threshold: 3 },
      { productName: 'מלונים', speciesLabel: 'גליל', gradeLabel: null, availableBoxes: 0, threshold: 0 },
    ];
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
      new Response(JSON.stringify(String(url).includes('low-stock') ? lowRows : [])));
    render(<AlertsBanner seasonId={7}/>);
    expect(await screen.findByText(/מלאי נמוך: עגבניות \(א\) - נותרו 2 קרטונים \(סף 3\)/)).toBeTruthy();
    expect(await screen.findByText(/אזל מהמלאי: מלונים \(גליל\)/)).toBeTruthy();
    const before = fetcher.mock.calls.filter(([url])=>String(url).includes('low-stock')).length;
    await act(async()=>window.dispatchEvent(new Event('alerts-changed')));
    await waitFor(()=>expect(fetcher.mock.calls.filter(([url])=>String(url).includes('low-stock')).length).toBeGreaterThan(before));
    fetcher.mockRestore();
  });

  it('renders nothing when there are no low-stock rows', async () => {
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify([])));
    const { container } = render(<AlertsBanner seasonId={7}/>);
    await waitFor(()=>expect(fetcher.mock.calls.length).toBeGreaterThan(0));
    expect(container.querySelector('.alerts')).toBeNull();
    fetcher.mockRestore();
  });
});
