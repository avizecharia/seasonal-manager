import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActionChat } from './ActionChat';
import { PaymentsPage } from '../Payment/PaymentsPage';
import { useCustomerAccount } from '../../Hooks/Customer/Customer.controll';

vi.mock('../../Services/Assistant/Assistant.dal', () => ({ fetchMessages: vi.fn(async () => []) }));
afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals(); });

const base = { customerId: 17, customerName: 'UIQA לקוח', direction: 'from_customer', partyName: 'UIQA לקוח', method: 'cash', pending: false, dueReached: false, seasonName: 'UIQA' };
const before = [{ ...base, id: 18, amount: 50, paidAt: Date.parse('2026-11-26T00:00:00Z') }];
const after = [{ ...base, id: 19, amount: 50, paidAt: Date.parse('2026-11-26T00:00:00Z') }, ...before];
const review = { confirmationId: 'rv-1', fingerprint: 'fp', expiresAt: Date.now() + 60000, items: [{ title: 'רישום תשלום מלקוח', data: { amount: 50 } }] };

function hosted(opts: { failConfirm?: boolean } = {}) {
  const calls = { payments: 0, account: 0, confirm: 0 };
  let committed = false;
  vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL) => {
    const u = String(url);
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
    if (u.endsWith('/status')) return json({ mode: 'synthetic_dev_only' });
    if (u.endsWith('/interpret')) return json({ reply: 'מוכן', review });
    if (u.endsWith('/confirm')) { calls.confirm++; if (opts.failConfirm) return json({ message: 'failed' }, 500); committed = true; return json({ id: 'rc-1', items: [], refresh: ['payments'] }); }
    if (u.includes('review/')) return json(review);
    if (u.includes('/api/payments')) { calls.payments++; return json(committed ? after : before); }
    if (u.includes('account')) { calls.account++; return json({ customerId: 17, ordersTotal: 0, paid: committed ? 100 : 50, balance: committed ? -100 : -50 }); }
    if (u.includes('seasons')) return json([{ id: 13, name: 'UIQA', year: 2026 }]);
    if (u.includes('customers')) return json([{ id: 17, name: 'UIQA לקוח', balance: 0, pendingChecks: 0 }]);
    return json([]);
  }));
  return calls;
}
const save = async () => {
  fireEvent.change(screen.getByLabelText('בקשת פעולה בשיחה'), { target: { value: 'רשום תשלום' } });
  fireEvent.click(screen.getByText('בדוק בקשה'));
  await screen.findByText('רישום תשלום מלקוח');
};

describe('assistant confirm refreshes already-mounted payments and balance views (jsdom, mocked HTTP)', () => {
  it('payments table and customer balance refetch once after a committed confirm, without remount or reload', async () => {
    const calls = hosted();
    const hook = renderHook(() => useCustomerAccount(17, 13));
    render(<MemoryRouter><PaymentsPage /><ActionChat conversation={9001} /></MemoryRouter>);
    await waitFor(() => expect(screen.getAllByText(/התקבל מלקוח/)).toHaveLength(1));
    await waitFor(() => expect(hook.result.current.data).toBeTruthy());
    const p0 = calls.payments, a0 = calls.account;
    await save();
    expect(calls.payments).toBe(p0); expect(calls.account).toBe(a0); // preview alone refreshes nothing
    fireEvent.click(screen.getByText('מאשר את כל השינויים'));
    await screen.findByText('כל הפעולות נשמרו בהצלחה.');
    await waitFor(() => expect(screen.getAllByText(/התקבל מלקוח/)).toHaveLength(2));
    await waitFor(() => expect((hook.result.current.data as any).balance).toBe(-100));
    await act(async () => { await new Promise(r => setTimeout(r, 100)); });
    expect(calls.payments).toBe(p0 + 1); expect(calls.account).toBe(a0 + 1); // exactly one refetch each, no loop
    expect(calls.confirm).toBe(1);
  });

  it('a failed confirm refetches nothing and leaves the payments table unchanged', async () => {
    const calls = hosted({ failConfirm: true });
    render(<MemoryRouter><PaymentsPage /><ActionChat conversation={9002} /></MemoryRouter>);
    await waitFor(() => expect(screen.getAllByText(/התקבל מלקוח/)).toHaveLength(1));
    const p0 = calls.payments;
    await save();
    fireEvent.click(screen.getByText('מאשר את כל השינויים'));
    await screen.findByRole('alert');
    await act(async () => { await new Promise(r => setTimeout(r, 100)); });
    expect(calls.payments).toBe(p0);
    expect(screen.getAllByText(/התקבל מלקוח/)).toHaveLength(1);
  });
});
