import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../../app';

const respond = (auth: { status: number; body?: unknown }) => {
  const calls: { url: string; body?: unknown }[] = [];
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const u = String(url);
    calls.push({ url: u, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (u.endsWith('/auth/me')) return new Response('{}', { status: 401 });
    if (u.includes('/auth/')) return new Response(auth.status === 204 ? null : JSON.stringify(auth.body ?? {}), { status: auth.status });
    return new Response('[]');
  }) as unknown as typeof fetch;
  return calls;
};

describe('שחזור סיסמה', () => {
  beforeEach(() => localStorage.clear());

  it('ממסך הכניסה עוברים לבקשת קישור, והאישור זהה לכל אימייל', async () => {
    const calls = respond({ status: 204 });
    render(<MemoryRouter><App /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'שכחתי סיסמה' }));
    fireEvent.change(screen.getByLabelText('אימייל'), { target: { value: 'A@Test.local' } });
    fireEvent.click(screen.getByRole('button', { name: 'שלח קישור' }));
    expect(await screen.findByText(/אם האימייל רשום במערכת/)).toBeTruthy();
    await waitFor(() => expect(calls.find((c) => c.url.endsWith('/auth/forgot-password'))?.body).toEqual({ email: 'a@test.local' }));
    // Back to login.
    fireEvent.click(screen.getByRole('button', { name: 'חזרה לכניסה' }));
    expect(await screen.findByRole('button', { name: 'כניסה' })).toBeTruthy();
  });

  it('אימייל לא תקין לא נשלח לשרת', async () => {
    const calls = respond({ status: 204 });
    render(<MemoryRouter><App /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'שכחתי סיסמה' }));
    fireEvent.change(screen.getByLabelText('אימייל'), { target: { value: 'not-an-email' } });
    fireEvent.click(screen.getByRole('button', { name: 'שלח קישור' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(calls.some((c) => c.url.endsWith('/auth/forgot-password'))).toBe(false);
  });

  it('קישור בלי טוקן מציג הודעה ולא שולח דבר', async () => {
    const calls = respond({ status: 204 });
    render(<MemoryRouter initialEntries={['/reset-password']}><App /></MemoryRouter>);
    expect(await screen.findByText(/קישור שחזור לא תקין/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'חזרה לכניסה' }));
    expect(await screen.findByRole('button', { name: 'כניסה' })).toBeTruthy();
    expect(calls.some((c) => c.url.endsWith('/auth/reset-password'))).toBe(false);
  });

  it('פתיחת הקישור בלבד לא שולחת דבר; שליחת סיסמה חדשה מנצלת את הטוקן ומחזירה לכניסה', async () => {
    const calls = respond({ status: 204 });
    const token = 'tok-1234567890-1234567890-1234567890';
    render(<MemoryRouter initialEntries={[`/reset-password?token=${token}`]}><App /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'איפוס סיסמה' })).toBeTruthy();
    // Merely opening the link sent nothing (mail scanners can open it safely).
    expect(calls.some((c) => c.url.endsWith('/auth/reset-password'))).toBe(false);

    fireEvent.change(screen.getByLabelText('סיסמה חדשה'), { target: { value: 'newpass99' } });
    fireEvent.change(screen.getByLabelText('אימות סיסמה חדשה'), { target: { value: 'newpass99' } });
    fireEvent.click(screen.getByRole('button', { name: 'שמור סיסמה' }));
    await waitFor(() => expect(calls.find((c) => c.url.endsWith('/auth/reset-password'))?.body).toEqual({ token, newPassword: 'newpass99' }));
    expect(await screen.findByText(/הסיסמה שונתה בהצלחה/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'לכניסה' }));
    expect(await screen.findByRole('button', { name: 'כניסה' })).toBeTruthy();
  });

  it('גם דפדפן מחובר או תקוע בהחלפת סיסמה מקבל את מסך האיפוס, והיציאה מנקה את הסשן המקומי', async () => {
    // /auth/me answers with a forced-change user: without the recovery route winning, this browser
    // would be stuck on the forced-change screen with no way to use the emailed link.
    const calls: string[] = [];
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL) => {
      const u = String(url);
      calls.push(u);
      if (u.endsWith('/auth/me')) return new Response(JSON.stringify({ id: 7, email: 'a@b.c', name: 'נועה', role: 'user', mustChangePassword: true }), { status: 200 });
      if (u.includes('/auth/')) return new Response(null, { status: 204 });
      return new Response('[]');
    }) as unknown as typeof fetch;
    const token = 'tok-1234567890-1234567890-1234567890';
    render(<MemoryRouter initialEntries={[`/reset-password?token=${token}`]}><App /></MemoryRouter>);
    // The reset form shows even though a session exists (forced-change or regular).
    expect(await screen.findByRole('heading', { name: 'איפוס סיסמה' })).toBeTruthy();

    fireEvent.change(screen.getByLabelText('סיסמה חדשה'), { target: { value: 'newpass99' } });
    fireEvent.change(screen.getByLabelText('אימות סיסמה חדשה'), { target: { value: 'newpass99' } });
    fireEvent.click(screen.getByRole('button', { name: 'שמור סיסמה' }));
    expect(await screen.findByText(/הסיסמה שונתה בהצלחה/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'לכניסה' }));
    // Local session cleared: the login screen is next, not the app shell.
    expect(await screen.findByRole('button', { name: 'כניסה' })).toBeTruthy();
  });

  it('טוקן שגוי מהשרת מוצג למשתמש', async () => {
    respond({ status: 400, body: { message: 'הקישור אינו תקף או שפג תוקפו. בקש קישור חדש' } });
    const token = 'tok-1234567890-1234567890-1234567890';
    render(<MemoryRouter initialEntries={[`/reset-password?token=${token}`]}><App /></MemoryRouter>);
    await screen.findByRole('heading', { name: 'איפוס סיסמה' });
    fireEvent.change(screen.getByLabelText('סיסמה חדשה'), { target: { value: 'newpass99' } });
    fireEvent.change(screen.getByLabelText('אימות סיסמה חדשה'), { target: { value: 'newpass99' } });
    fireEvent.click(screen.getByRole('button', { name: 'שמור סיסמה' }));
    expect(await screen.findByText(/הקישור אינו תקף/)).toBeTruthy();
  });
});
