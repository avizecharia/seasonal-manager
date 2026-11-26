import { MailSendError, buildResetMime, createGmailMailer, createMailer } from './mailer';

const env = { GMAIL_CLIENT_ID: 'cid', GMAIL_CLIENT_SECRET: 'sec', GMAIL_REFRESH_TOKEN: 'rt', MAIL_FROM: 'sender@example.test' } as NodeJS.ProcessEnv;
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const ok = () => json(200, { id: 'm1' });
const tok = () => json(200, { access_token: 'at1', expires_in: 3600 });

type Call = { url: string; init: RequestInit };
const harness = (responses: (Response | Error)[]) => {
  const calls: Call[] = [];
  let t = 1_000_000;
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const r = responses.shift();
    if (!r) throw new Error('unexpected extra request');
    if (r instanceof Error) throw r;
    return r;
  }) as unknown as typeof fetch;
  const alerts: string[] = [];
  const m = createGmailMailer(env, fetchImpl, () => t, (h) => alerts.push(h.state))!;
  return { m, calls, alerts, advance: (ms: number) => (t += ms) };
};
const send = (m: ReturnType<typeof harness>['m']) => m.sendPasswordReset('user@example.test', 'https://app.test/reset-password?token=abc');
const kindOf = async (p: Promise<void>) => (await p.then(() => null, (e) => (e as MailSendError).kind));

describe('gmail mailer', () => {
  it('null when not configured; createMailer falls back to brevo/null', () => {
    expect(createGmailMailer({ MAIL_FROM: 'a@b.c' } as NodeJS.ProcessEnv)).toBeNull();
    expect(createMailer({} as NodeJS.ProcessEnv)).toBeNull();
  });

  it('refreshes a token then sends a base64url RFC822 message with a bearer token', async () => {
    const h = harness([tok(), ok()]);
    await send(h.m);
    expect(h.calls[0]!.url).toBe('https://oauth2.googleapis.com/token');
    expect(String(h.calls[0]!.init.body)).toContain('grant_type=refresh_token');
    expect(h.calls[1]!.url).toBe('https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
    expect((h.calls[1]!.init.headers as Record<string, string>)['authorization']).toBe('Bearer at1');
    const raw = JSON.parse(String(h.calls[1]!.init.body)).raw as string;
    expect(raw).toMatch(/^[A-Za-z0-9_-]+$/);
    const mime = Buffer.from(raw, 'base64url').toString('utf8');
    expect(mime).toContain('To: <user@example.test>');
    expect(mime).toContain('From: ');
    expect(mime).toContain('sender@example.test');
    expect(h.m.health().state).toBe('ok');
  });

  it('reuses the cached access token on the next send', async () => {
    const h = harness([tok(), ok(), ok()]);
    await send(h.m);
    await send(h.m);
    expect(h.calls.map((c) => c.url).filter((u) => u.includes('oauth2')).length).toBe(1);
  });

  it('401 on send: refreshes once and retries once, then succeeds', async () => {
    const h = harness([tok(), json(401, { error: { status: 'UNAUTHENTICATED' } }), tok(), ok()]);
    await send(h.m);
    expect(h.calls.length).toBe(4);
    expect(h.m.health().state).toBe('ok');
  });

  it('401 twice: token_dead, alert raised, sending stops with no further network calls', async () => {
    const h = harness([tok(), json(401, {}), tok(), json(401, {})]);
    expect(await kindOf(send(h.m))).toBe('token_dead');
    expect(h.m.unavailable()).toBe(true);
    expect(h.m.health().state).toBe('token_dead');
    expect(h.m.health().pausedUntil).toBeNull();
    expect(h.alerts).toEqual(['token_dead']);
    const n = h.calls.length;
    h.advance(24 * 60 * 60_000);
    expect(h.m.unavailable()).toBe(true); // never self-heals: needs a new token
    expect(h.calls.length).toBe(n);
  });

  it.each(['invalid_grant', 'invalid_client', 'unauthorized_client'])('token refresh %s: token_dead', async (code) => {
    const h = harness([json(400, { error: code })]);
    expect(await kindOf(send(h.m))).toBe('token_dead');
    expect(h.m.unavailable()).toBe(true);
    expect(h.m.health().lastError).toContain(code);
  });

  it('permanent 403 (scope or API not enabled): token_dead', async () => {
    const h = harness([tok(), json(403, { error: { errors: [{ reason: 'insufficientPermissions' }] } })]);
    expect(await kindOf(send(h.m))).toBe('token_dead');
  });

  it('403 dailyLimitExceeded: rate_limited pause (default 1h), recovers after the pause, alert once', async () => {
    const h = harness([tok(), json(403, { error: { errors: [{ reason: 'dailyLimitExceeded' }] } })]);
    expect(await kindOf(send(h.m))).toBe('rate_limited');
    expect(h.m.unavailable()).toBe(true);
    h.advance(59 * 60_000);
    expect(h.m.unavailable()).toBe(true);
    h.advance(2 * 60_000);
    expect(h.m.unavailable()).toBe(false);
    expect(h.alerts).toEqual(['rate_limited']);
  });

  it('429 with Retry-After honors it, capped at 6h', async () => {
    const h = harness([tok(), json(429, {}, { 'retry-after': '120' })]);
    await kindOf(send(h.m));
    h.advance(119_000);
    expect(h.m.unavailable()).toBe(true);
    h.advance(2_000);
    expect(h.m.unavailable()).toBe(false);
    const h2 = harness([tok(), json(429, {}, { 'retry-after': '999999' })]);
    await kindOf(send(h2.m));
    h2.advance(6 * 60 * 60_000 + 1);
    expect(h2.m.unavailable()).toBe(false);
  });

  it('5xx and network errors are transient; the breaker opens after 3 and closes after the reset window', async () => {
    const h = harness([tok(), json(500, {}), json(503, {}), new Error('boom')]);
    expect(await kindOf(send(h.m))).toBe('transient');
    expect(await kindOf(send(h.m))).toBe('transient');
    expect(h.m.unavailable()).toBe(false);
    expect(await kindOf(send(h.m))).toBe('transient');
    expect(h.m.unavailable()).toBe(true);
    expect(h.m.health().state).toBe('degraded');
    h.advance(61_000);
    expect(h.m.unavailable()).toBe(false);
  });

  it('rejects header injection (CR/LF in the recipient) before any network call', async () => {
    const h = harness([]);
    await expect(h.m.sendPasswordReset('a@b.c\r\nBcc: x@y.z', 'https://app.test/r')).rejects.toThrow();
    expect(h.calls.length).toBe(0);
  });

  it('never puts the refresh token or client secret in health()', async () => {
    const h = harness([json(400, { error: 'invalid_grant' })]);
    await kindOf(send(h.m));
    const text = JSON.stringify(h.m.health());
    expect(text).not.toContain('rt');
    expect(text).not.toContain('sec');
  });

  it('buildResetMime carries Hebrew subject/body as UTF-8 base64 and the link', () => {
    const mime = buildResetMime('s@e.t', 'ניהול עסק', 'u@e.t', 'https://app.test/reset-password?token=abc');
    expect(mime).toContain('=?UTF-8?B?');
    expect(mime).toContain('multipart/alternative');
    const parts = mime.split('\r\n\r\n').slice(1);
    expect(Buffer.from(parts.join('').replace(/\r\n/g, '').match(/[A-Za-z0-9+/=]{40,}/)![0], 'base64').length).toBeGreaterThan(10);
  });
});

describe('mailer health in the drain response', () => {
  it('SecurityService.mailerHealth returns null for mailers without health, health() otherwise', async () => {
    const { SecurityService } = await import('./security.service');
    const plain = { sendPasswordReset: async () => undefined, unavailable: () => false };
    const svc = (m: unknown) => new (SecurityService as unknown as new (...a: unknown[]) => InstanceType<typeof SecurityService>)(undefined, undefined, undefined, undefined, undefined, m);
    expect(svc(plain).mailerHealth()).toBeNull();
    const h = { provider: 'gmail', state: 'token_dead', pausedUntil: null, failures: {}, lastError: 'x' };
    expect(svc({ ...plain, health: () => h }).mailerHealth()).toEqual(h);
  });

  describe('what the error proves about delivery (sendIssued / certainlyNotSent)', () => {
    const errOf = async (p: Promise<void>) => (await p.then(() => null, (e) => e as MailSendError)) as MailSendError;
    it('refresh rejected BEFORE any send request: certainly not sent', async () => {
      const h = harness([json(400, { error: 'invalid_grant' })]);
      const e = await errOf(send(h.m));
      expect([e.kind, e.sendIssued, e.certainlyNotSent]).toEqual(['token_dead', false, true]);
    });
    it('refresh 429 before sending: certainly not sent (rate_limited)', async () => {
      const h = harness([json(429, {})]);
      const e = await errOf(send(h.m));
      expect([e.kind, e.certainlyNotSent]).toEqual(['rate_limited', true]);
    });
    it.each([
      ['403 permission', [tok(), json(403, { error: { errors: [{ reason: 'insufficientPermissions' }] } })], 'token_dead'],
      ['403 daily limit', [tok(), json(403, { error: { errors: [{ reason: 'dailyLimitExceeded' }] } })], 'rate_limited'],
      ['429 on send', [tok(), json(429, {})], 'rate_limited'],
      ['401 twice', [tok(), json(401, {}), tok(), json(401, {})], 'token_dead'],
      ['5xx', [tok(), json(503, {})], 'transient'],
      ['network error', [tok(), new Error('socket hang up')], 'transient'],
    ] as const)('after a send request was issued (%s): never "certainly not sent"', async (_n, responses, kind) => {
      const h = harness([...responses] as (Response | Error)[]);
      const e = await errOf(send(h.m));
      expect(e.kind).toBe(kind);
      expect(e.sendIssued).toBe(true);
      expect(e.certainlyNotSent).toBe(false);
    });
    it('401 on the first send then a refresh rejection: the first send was issued, so still not "certainly not sent"', async () => {
      const h = harness([tok(), json(401, {}), json(400, { error: 'invalid_grant' })]);
      const e = await errOf(send(h.m));
      expect([e.kind, e.sendIssued, e.certainlyNotSent]).toEqual(['token_dead', true, false]);
    });
    it('credentialId changes with the credential and exposes no secret', () => {
      const a = createGmailMailer(env, fetch)!.credentialId();
      const b = createGmailMailer({ ...env, GMAIL_REFRESH_TOKEN: 'other' } as NodeJS.ProcessEnv, fetch)!.credentialId();
      expect(a).not.toBe(b);
      expect(a).not.toContain('rt');
    });
  });
});
