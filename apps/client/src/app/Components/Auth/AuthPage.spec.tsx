import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../../app';

const respond = (me: number, auth: { status: number; body: unknown }, meBody?: unknown) => {
  const calls: { url: string; body?: unknown }[] = [];
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const u = String(url);
    calls.push({ url: u, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (u.endsWith('/auth/me')) return me === 200
      ? new Response(JSON.stringify(meBody ?? { id: 1, email: 'a@test.local', role: 'user', mustChangePassword: false }))
      : new Response('{}', { status: 401 });
    if (u.includes('/auth/')) return new Response(auth.status === 204 ? null : JSON.stringify(auth.body), { status: auth.status });
    return new Response('[]');
  }) as unknown as typeof fetch;
  return calls;
};

const fill = (email: string, password: string) => {
  fireEvent.change(screen.getByLabelText('אימייל'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('סיסמה'), { target: { value: password } });
};

describe('כניסה', () => {
  beforeEach(() => localStorage.clear());

  it('בלי התחברות מוצג מסך כניסה בלבד, בלי אפשרות הרשמה, וסיסמה קצרה לא נשלחת', async () => {
    const calls = respond(401, { status: 200, body: {} });
    render(<MemoryRouter><App /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'כניסה' })).toBeTruthy();
    expect(screen.queryByText('אין לי חשבון, צור חשבון חדש')).toBeNull();
    fill('a@test.local', '123');
    fireEvent.click(screen.getByRole('button', { name: 'כניסה' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(calls.some((c) => c.url.endsWith('/auth/login'))).toBe(false);
  });

  it('כניסה שולחת אימייל באותיות קטנות וסיסמה, ואחריה נכנסים לאפליקציה', async () => {
    const calls = respond(401, { status: 200, body: { id: 2, email: 'new@test.local', role: 'user', mustChangePassword: false } });
    render(<MemoryRouter><App /></MemoryRouter>);
    await screen.findByRole('heading', { name: 'כניסה' });
    fill('New@Test.local', 'abcdefgh');
    fireEvent.click(screen.getByRole('button', { name: 'כניסה' }));
    await waitFor(() => expect(calls.find((c) => c.url.endsWith('/auth/login'))?.body).toEqual({ email: 'new@test.local', password: 'abcdefgh' }));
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
    const calls = respond(401, { status: 200, body: { id: 1, email: 'a@test.local', role: 'user', mustChangePassword: false } });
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

describe('משתמש חדש על ידי מנהל', () => {
  beforeEach(() => localStorage.clear());

  it('מנהל רואה כפתור משתמש חדש', async () => {
    respond(200, { status: 200, body: {} }, { id: 1, email: 'admin@test.local', role: 'admin', mustChangePassword: false });
    render(<MemoryRouter><App /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: 'משתמש חדש' })).toBeTruthy();
  });

  it('משתמש רגיל לא רואה כפתור משתמש חדש', async () => {
    respond(200, { status: 200, body: {} });
    render(<MemoryRouter><App /></MemoryRouter>);
    await screen.findByText('a@test.local');
    expect(screen.queryByRole('button', { name: 'משתמש חדש' })).toBeNull();
  });

  it('יצירת משתמש שולחת אימייל וסיסמה זמנית ומציגה הודעת הצלחה', async () => {
    const calls = respond(200, { status: 201, body: { id: 3, email: 'b@test.local', role: 'user', mustChangePassword: true } }, { id: 1, email: 'admin@test.local', role: 'admin', mustChangePassword: false });
    render(<MemoryRouter><App /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'משתמש חדש' }));
    fireEvent.change(screen.getByLabelText('אימייל'), { target: { value: 'B@Test.local' } });
    fireEvent.change(screen.getByLabelText('סיסמה זמנית'), { target: { value: 'temp1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'צור משתמש' }));
    await waitFor(() => expect(calls.find((c) => c.url.endsWith('/auth/signup'))?.body).toEqual({ email: 'b@test.local', password: 'temp1234' }));
    expect(await screen.findByText(/נוצר/)).toBeTruthy();
  });
});

describe('החלפת סיסמה', () => {
  beforeEach(() => localStorage.clear());

  const fillChange = (current: string, next: string, confirm: string) => {
    fireEvent.change(screen.getByLabelText('סיסמה נוכחית'), { target: { value: current } });
    fireEvent.change(screen.getByLabelText('סיסמה חדשה'), { target: { value: next } });
    fireEvent.change(screen.getByLabelText('אימות סיסמה חדשה'), { target: { value: confirm } });
  };

  it('משתמש עם mustChangePassword רואה מסך החלפה בלבד ולא את האפליקציה', async () => {
    respond(200, { status: 200, body: {} }, { id: 1, email: 'a@test.local', role: 'user', mustChangePassword: true });
    render(<MemoryRouter><App /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'החלפת סיסמה' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'התנתק' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'מלאי' })).toBeNull();
  });

  it('החלפה מוצלחת שולחת סיסמה נוכחית וחדשה ופותחת את האפליקציה', async () => {
    const calls = respond(200, { status: 204, body: {} }, { id: 1, email: 'a@test.local', role: 'user', mustChangePassword: true });
    render(<MemoryRouter><App /></MemoryRouter>);
    await screen.findByRole('heading', { name: 'החלפת סיסמה' });
    fillChange('temp1234', 'newpass99', 'newpass99');
    fireEvent.click(screen.getByRole('button', { name: 'שמור סיסמה' }));
    await waitFor(() => expect(calls.find((c) => c.url.endsWith('/auth/change-password'))?.body).toEqual({ currentPassword: 'temp1234', newPassword: 'newpass99' }));
    expect(await screen.findByText('a@test.local')).toBeTruthy();
  });

  it('אימות לא תואם לא נשלח לשרת', async () => {
    const calls = respond(200, { status: 204, body: {} }, { id: 1, email: 'a@test.local', role: 'user', mustChangePassword: true });
    render(<MemoryRouter><App /></MemoryRouter>);
    await screen.findByRole('heading', { name: 'החלפת סיסמה' });
    fillChange('temp1234', 'newpass99', 'other99xx');
    fireEvent.click(screen.getByRole('button', { name: 'שמור סיסמה' }));
    expect(await screen.findByText('הסיסמאות החדשות אינן זהות')).toBeTruthy();
    expect(calls.some((c) => c.url.endsWith('/auth/change-password'))).toBe(false);
  });

  it('שדה חובה וסיסמה קצרה מקבלים הודעות מנחות ולא שגיאה גנרית', async () => {
    respond(200, { status: 204, body: {} }, { id: 1, email: 'a@test.local', role: 'user', mustChangePassword: true });
    render(<MemoryRouter><App /></MemoryRouter>);
    await screen.findByRole('heading', { name: 'החלפת סיסמה' });
    fillChange('', 'newpass99', 'newpass99');
    fireEvent.click(screen.getByRole('button', { name: 'שמור סיסמה' }));
    expect(await screen.findByText('חובה להזין את הסיסמה הנוכחית')).toBeTruthy();
    fillChange('temp1234', 'short', 'short');
    fireEvent.click(screen.getByRole('button', { name: 'שמור סיסמה' }));
    expect(await screen.findByText('הסיסמה חייבת להיות באורך 8 תווים לפחות')).toBeTruthy();
  });

  it('שינוי סיסמה יזום מהכותרת זמין לכל משתמש', async () => {
    const calls = respond(200, { status: 204, body: {} });
    render(<MemoryRouter><App /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'שנה סיסמה' }));
    fillChange('oldpass1', 'newpass99', 'newpass99');
    fireEvent.click(screen.getByRole('button', { name: 'שמור סיסמה' }));
    await waitFor(() => expect(calls.find((c) => c.url.endsWith('/auth/change-password'))?.body).toEqual({ currentPassword: 'oldpass1', newPassword: 'newpass99' }));
    expect(await screen.findByText('הסיסמה שונתה')).toBeTruthy();
  });
});
