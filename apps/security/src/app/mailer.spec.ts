import { createBrevoMailer } from './mailer';

describe('createBrevoMailer', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
    delete process.env['MAIL_API_KEY'];
    delete process.env['MAIL_FROM'];
  });

  it('לא מוגדר: בלי מפתח או שולח מחזיר null', () => {
    expect(createBrevoMailer({})).toBeNull();
    expect(createBrevoMailer({ MAIL_API_KEY: 'k' })).toBeNull();
    expect(createBrevoMailer({ MAIL_FROM: 'a@b.c' })).toBeNull();
  });

  it('שולח ל-Brevo עם השולח, הנמען והקישור, ומאפס את מפסק הכשלונות', async () => {
    const fetchMock = jest.fn(async () => new Response('{}', { status: 201 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const mailer = createBrevoMailer({ MAIL_API_KEY: 'key-1', MAIL_FROM: 'biz@example.com' })!;
    expect(mailer).not.toBeNull();
    expect(mailer.unavailable()).toBe(false);

    await mailer.sendPasswordReset('user@example.com', 'https://app.test/reset-password?token=tok-1');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect((init.headers as Record<string, string>)['api-key']).toBe('key-1');
    const payload = JSON.parse(String(init.body)) as { sender: { email: string }; to: { email: string }[]; subject: string; textContent: string };
    expect(payload.sender.email).toBe('biz@example.com');
    expect(payload.to).toEqual([{ email: 'user@example.com' }]);
    expect(payload.textContent).toContain('https://app.test/reset-password?token=tok-1');
    expect(payload.textContent).toContain('30');
    expect(mailer.unavailable()).toBe(false);
  });

  it('שלושה כשלונות רצופים פותחים את המפסק הגלובלי, והצלחה סוגרת אותו', async () => {
    let ok = false;
    globalThis.fetch = (jest.fn(async () => {
      if (!ok) throw new Error('network down');
      return new Response('{}', { status: 201 });
    })) as unknown as typeof fetch;
    const mailer = createBrevoMailer({ MAIL_API_KEY: 'key-1', MAIL_FROM: 'biz@example.com' })!;

    for (let i = 0; i < 2; i++) {
      await expect(mailer.sendPasswordReset('u@e.c', 'https://app.test/x')).rejects.toThrow();
      expect(mailer.unavailable()).toBe(false);
    }
    await expect(mailer.sendPasswordReset('u@e.c', 'https://app.test/x')).rejects.toThrow();
    expect(mailer.unavailable()).toBe(true);

    ok = true;
    await mailer.sendPasswordReset('u@e.c', 'https://app.test/x');
    expect(mailer.unavailable()).toBe(false);
  });

});
