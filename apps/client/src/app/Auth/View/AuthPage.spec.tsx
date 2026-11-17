import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../../app';

const respond = (me: number, auth: { status: number; body: unknown }) => {
  const calls: { url: string; body?: unknown }[] = [];
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const u = String(url);
    calls.push({ url: u, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (u.endsWith('/auth/me')) return me === 200 ? new Response(JSON.stringify({ id: 1, email: 'a@test.local' })) : new Response('{}', { status: 401 });
    if (u.includes('/auth/')) return new Response(auth.status === 204 ? null : JSON.stringify(auth.body), { status: auth.status });
    return new Response('[]');
  }) as unknown as typeof fetch;
  return calls;
};

const fill = (email: string, password: string) => {
  fireEvent.change(screen.getByLabelText('אימייל'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('סיסמה'), { target: { value: password } });
};

describe('כניסה והרשמה', () => {
  beforeEach(() => localStorage.clear());

  it('בלי התחברות מוצג מסך כניסה, וסיסמה קצרה לא נשלחת', async () => {
    const calls = respond(401, { status: 200, body: {} });
    render(<MemoryRouter><App /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'כניסה' })).toBeTruthy();
    fill('a@test.local', '123');
    fireEvent.click(screen.getByRole('button', { name: 'כניסה' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(calls.some((c) => c.url.endsWith('/auth/login'))).toBe(false);
  });

  it('הרשמה שולחת אימייל באותיות קטנות וסיסמה, ואחריה נכנסים לאפליקציה', async () => {
    const calls = respond(401, { status: 201, body: { id: 2, email: 'new@test.local' } });
    render(<MemoryRouter><App /></MemoryRouter>);
    fireEvent.click(await screen.findByText('אין לי חשבון, צור חשבון חדש'));
    fill('New@Test.local', 'abcdefgh');
    fireEvent.click(screen.getByRole('button', { name: 'צור חשבון' }));
    await waitFor(() => expect(calls.find((c) => c.url.endsWith('/auth/signup'))?.body).toEqual({ email: 'new@test.local', password: 'abcdefgh' }));
    expect(await screen.findByText('new@test.local')).toBeTruthy();
    expect(await screen.findByText(/עדיין אין עונות/)).toBeTruthy();
  });

  it('שגיאת שרת מוצגת למשתמש', async () => {
    respond(401, { status: 401, body: { message: 'אימייל או סיסמה שגויים' } });
    render(<MemoryRouter><App /></MemoryRouter>);
    await screen.findByRole('heading', { name: 'כניסה' });
    fill('a@test.local', 'abcdefgh');
    fireEvent.click(screen.getByRole('button', { name: 'כניסה' }));
    expect(await screen.findByText('אימייל או סיסמה שגויים')).toBeTruthy();
  });

  it('שליחה כפולה באותו רגע פוגעת בשרת פעם אחת בלבד', async () => {
    const calls = respond(401, { status: 200, body: { id: 1, email: 'a@test.local' } });
    render(<MemoryRouter><App /></MemoryRouter>);
    await screen.findByRole('heading', { name: 'כניסה' });
    fill('a@test.local', 'abcdefgh');
    const button = screen.getByRole('button', { name: 'כניסה' });
    fireEvent.click(button);
    fireEvent.click(button);
    await screen.findByText('a@test.local');
    expect(calls.filter((c) => c.url.endsWith('/auth/login')).length).toBe(1);
  });

  it('התנתקות שנכשלה בשרת מוצגת למשתמש והוא נשאר מחובר', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => undefined);
    respond(200, { status: 503, body: { message: 'ההתנתקות נכשלה, נסו שוב בעוד רגע' } });
    render(<MemoryRouter><App /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'התנתק' }));
    await waitFor(() => expect(alertSpy).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'התנתק' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'כניסה' })).toBeNull();
    alertSpy.mockRestore();
  });

  it('משתמש מחובר רואה את האפליקציה ויכול להתנתק', async () => {
    respond(200, { status: 204, body: {} });
    render(<MemoryRouter><App /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'התנתק' }));
    expect(await screen.findByRole('heading', { name: 'כניסה' })).toBeTruthy();
  });
});
