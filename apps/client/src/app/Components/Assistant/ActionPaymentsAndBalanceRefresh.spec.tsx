import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActionChat } from './ActionChat';
import { PaymentsPage } from '../Payment/PaymentsPage';
import { CustomerAccountPanel } from '../Customer/CustomerAccountPanel';
import { BUSINESS_DATA_CHANGED } from '../../Helpers/Shared/BusinessData.helpers';

// jsdom + mocked HTTP. Real PaymentsPage, real CustomerAccountPanel and real ActionChat in one tree.
// This proves the client wiring only; it says nothing about the hosted server or a real browser.
vi.mock('../../Services/Assistant/Assistant.dal', () => ({ fetchMessages: vi.fn(async () => []) }));
afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals(); });

const base = { customerId: 17, customerName: 'UIQA לקוח', direction: 'from_customer', partyName: 'UIQA לקוח', method: 'cash', pending: false, dueReached: false, seasonName: 'UIQA' };
const before = [{ ...base, id: 18, amount: 50, paidAt: Date.parse('2026-11-26T00:00:00Z') }];
const after = [{ ...base, id: 19, amount: 50, paidAt: Date.parse('2026-11-26T00:00:00Z') }, ...before];
const season = { id: 13, name: 'UIQA', year: 2026, categoryId: 1 } as never;
const account = (paid: number, balance: number) => ({ ordersTotal: 0, paid, balance, pendingChecks: 0, season: { waitingDeliveryTotal: 0, deliveredTotal: 0, total: 0 } });
const reviewOf = (id: string) => ({ confirmationId: id, fingerprint: 'fp', expiresAt: Date.now() + 60000, items: [{ title: 'רישום תשלום מלקוח', data: { amount: 50 } }] });

function hosted(receiptId: string, opts: { failConfirm?: boolean } = {}) {
  const review = reviewOf('rv-' + receiptId);
  const calls = { payments: 0, account: 0, confirm: 0, unexpected: [] as string[] };
  let committed = false;
  vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL) => {
    const u = String(url);
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
    if (u.endsWith('/status')) return json({ mode: 'synthetic_dev_only' });
    if (u.endsWith('/interpret')) return json({ reply: 'מוכן', review });
    if (u.endsWith('/confirm')) { calls.confirm++; if (opts.failConfirm) return json({ message: 'failed' }, 500); committed = true; return json({ id: receiptId, items: [], refresh: ['payments'] }); }
    if (u.includes('/review/')) return json(committed ? { ...review, receipt: { id: receiptId, items: [], refresh: ['payments'] } } : review);
    if (u.startsWith('/api/payments')) { calls.payments++; return json(committed ? after : before); }
    if (u.startsWith('/api/customers/17/account')) { calls.account++; return json(committed ? account(100, -100) : account(50, -50)); }
    if (u.startsWith('/api/suppliers/settlements')) return json([]);
    if (u.startsWith('/api/seasons')) return json([{ id: 13, name: 'UIQA', year: 2026 }]);
    if (u.startsWith('/api/customers')) return json([{ id: 17, name: 'UIQA לקוח', balance: 0, pendingChecks: 0 }]);
    calls.unexpected.push(u);
    return json({ message: 'unexpected' }, 404);
  }));
  return calls;
}
const dataRows = () => within(screen.getByRole('table')).getAllByRole('row').filter(r => within(r).queryAllByRole('columnheader').length === 0 && /UIQA לקוח/.test(r.textContent ?? '') && /התקבל מלקוח/.test(r.textContent ?? ''));
const standing = (c: HTMLElement) => { const row = [...c.querySelectorAll('.row')].find(r => /יתרת זכות|חוב הלקוח|מצב החשבון/.test(r.textContent ?? '')); return row ? row.textContent ?? '' : ''; };
const events = () => { const seen: unknown[] = []; const h = (e: Event) => seen.push((e as CustomEvent).detail); window.addEventListener(BUSINESS_DATA_CHANGED, h); return { seen, stop: () => window.removeEventListener(BUSINESS_DATA_CHANGED, h) }; };
const preview = async () => {
  fireEvent.change(screen.getByLabelText('בקשת פעולה בשיחה'), { target: { value: 'רשום תשלום' } });
  fireEvent.click(screen.getByText('בדוק בקשה'));
  await screen.findByText('רישום תשלום מלקוח');
};
const settle = () => act(async () => { await new Promise(r => setTimeout(r, 150)); });

describe('assistant confirm refreshes already-mounted payments table and visible customer balance (jsdom, mocked HTTP)', () => {
  it('after one committed confirm both views refetch exactly once, one event total, no unexpected HTTP', async () => {
    const calls = hosted('rc-main'); const ev = events();
    const { container } = render(<MemoryRouter><PaymentsPage /><div data-testid="panel"><CustomerAccountPanel customerId={17} season={season} /></div><ActionChat conversation={9001} /></MemoryRouter>);
    await waitFor(() => expect(dataRows()).toHaveLength(1));
    await waitFor(() => expect(standing(container)).toMatch(/50\.00/));
    const p0 = calls.payments, a0 = calls.account;
    await preview(); await settle();
    expect(ev.seen).toHaveLength(0); expect(calls.payments).toBe(p0); expect(calls.account).toBe(a0); // preview refreshes nothing
    fireEvent.click(screen.getByText('מאשר את כל השינויים'));
    await screen.findByText('כל הפעולות נשמרו בהצלחה.');
    await waitFor(() => expect(dataRows()).toHaveLength(2));
    await waitFor(() => expect(standing(container)).toMatch(/100\.00/));
    await settle();
    expect(standing(container)).not.toMatch(/\b50\.00/);
    expect(ev.seen).toHaveLength(1); expect(ev.seen[0]).toMatchObject({ domain: 'action' });
    expect(calls.payments).toBe(p0 + 1); expect(calls.account).toBe(a0 + 1); expect(calls.confirm).toBe(1);
    expect(calls.unexpected).toEqual([]);
    ev.stop();
  });

  it('a double click on confirm and a remount that recovers the same durable receipt emit no second event or refetch', async () => {
    const calls = hosted('rc-dedupe'); const ev = events();
    const first = render(<MemoryRouter><PaymentsPage /><ActionChat conversation={9003} /></MemoryRouter>);
    await waitFor(() => expect(dataRows()).toHaveLength(1));
    const p0 = calls.payments;
    await preview();
    const btn = screen.getByText('מאשר את כל השינויים');
    fireEvent.click(btn); fireEvent.click(btn);
    await screen.findByText('כל הפעולות נשמרו בהצלחה.');
    await waitFor(() => expect(dataRows()).toHaveLength(2));
    await settle();
    expect(calls.confirm).toBe(1); expect(ev.seen).toHaveLength(1); expect(calls.payments).toBe(p0 + 1);
    first.unmount();
    sessionStorage.setItem('assistant-action-review-9003', 'rv-rc-dedupe'); // the saved review id the panel resumes from
    render(<MemoryRouter><PaymentsPage /><ActionChat conversation={9003} /></MemoryRouter>);
    await waitFor(() => expect(dataRows()).toHaveLength(2));
    await settle();
    expect(calls.confirm).toBe(1); expect(ev.seen).toHaveLength(1); // same receipt id: no re-commit, no second event
    expect(calls.unexpected).toEqual([]);
    ev.stop();
  });

  it('a failed confirm emits nothing, refetches nothing and leaves both views unchanged', async () => {
    const calls = hosted('rc-fail', { failConfirm: true }); const ev = events();
    const { container } = render(<MemoryRouter><PaymentsPage /><div><CustomerAccountPanel customerId={17} season={season} /></div><ActionChat conversation={9002} /></MemoryRouter>);
    await waitFor(() => expect(dataRows()).toHaveLength(1));
    await waitFor(() => expect(standing(container)).toMatch(/50\.00/));
    const p0 = calls.payments, a0 = calls.account;
    await preview();
    fireEvent.click(screen.getByText('מאשר את כל השינויים'));
    await screen.findByRole('alert');
    await settle();
    expect(ev.seen).toHaveLength(0); expect(calls.payments).toBe(p0); expect(calls.account).toBe(a0);
    expect(dataRows()).toHaveLength(1); expect(standing(container)).toMatch(/50\.00/);
    expect(calls.unexpected).toEqual([]);
    ev.stop();
  });
});
