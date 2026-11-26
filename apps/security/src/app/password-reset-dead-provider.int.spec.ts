import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from 'pg';
import { DataSource } from 'typeorm';
import { buildSecurityDataSourceOptions } from './database/data-source';
import { ALL_SECURITY_ENTITIES } from './entities/entities';
import { SecurityAuthController } from './auth.controller';
import { InternalController } from './internal.controller';
import { SecurityService } from './security.service';
import { MAILER, MailSendError, PasswordResetMailer, createGmailMailer } from './mailer';
import { hashPassword } from './auth.helpers';

const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;

/**
 * A dead provider credential must (a) never burn a request's attempt budget or leave a live unsent
 * token, (b) survive process restarts - modelled by building a brand-new mailer instance per
 * "cold start" - because the pause lives in the queue row, and (c) fail the scheduled drain call
 * loudly (503) without touching the anonymous recovery answers.
 */
d('ספק מייל מת: ללא שריפת ניסיונות, השהיה עמידה, כשל ויזואלי בדריין', () => {
  const schema = `deadprov_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  let app: INestApplication;
  let service: SecurityService;
  let base: string;
  const KEY = 'test-internal-key-test-internal-key';
  let fetchCalls = 0;
  let mode: 'dead' | 'ok' = 'dead';
  const fakeFetch = (async (u: string) => {
    fetchCalls += 1;
    if (String(u).includes('oauth2')) {
      return mode === 'dead'
        ? new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 })
        : new Response(JSON.stringify({ access_token: 'at', expires_in: 3600 }), { status: 200 });
    }
    return new Response(JSON.stringify({ id: 'm' }), { status: 200 });
  }) as unknown as typeof fetch;
  const env = { GMAIL_CLIENT_ID: 'c', GMAIL_CLIENT_SECRET: 's', GMAIL_REFRESH_TOKEN: 'r', MAIL_FROM: 'from@example.test' } as NodeJS.ProcessEnv;
  const coldStart = () => createGmailMailer(env, fakeFetch, Date.now, () => undefined)!;
  // The service holds one mailer; a Proxy lets the test swap in a fresh instance (a new cold start).
  let current: PasswordResetMailer = coldStart();
  const proxy = {
    sendPasswordReset: (to: string, u: string, t?: number) => current.sendPasswordReset(to, u, t),
    unavailable: () => current.unavailable(),
    health: () => (current as unknown as { health(): unknown }).health(),
    credentialId: () => (current as unknown as { credentialId?: () => string }).credentialId?.() ?? null,
  };
  const drainHttp = () => fetch(`${base}/api/internal/drain-resets`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-internal-key': KEY }, body: '{}' });

  beforeAll(async () => {
    process.env['INTERNAL_KEY'] = KEY;
    process.env['APP_BASE_URL'] = 'https://app.test';
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`CREATE SCHEMA "${schema}"`);
    await c.end();
    const mod = await Test.createTestingModule({
      imports: [TypeOrmModule.forRoot(buildSecurityDataSourceOptions({ ...process.env, DB_SCHEMA: schema })), TypeOrmModule.forFeature(ALL_SECURITY_ENTITIES)],
      controllers: [SecurityAuthController, InternalController],
      providers: [SecurityService, { provide: MAILER, useValue: proxy }],
    }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
    await app.listen(0);
    base = await app.getUrl();
    service = app.get(SecurityService);
    await app.get(DataSource).query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('owner@test.local', $1)`, [hashPassword('whatever1')]);
  }, 60000);

  afterAll(async () => {
    await app?.close();
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await c.end();
  });

  it('dead token: the attempt is given back, the unsent token is retired, the row is pushed out durably', async () => {
    const ds = app.get(DataSource);
    await service.requestPasswordReset('owner@test.local');
    const t0 = Date.now();
    const res = await service.drainResetDeliveries();
    expect(res).toEqual({ sent: 0, processed: 1 });
    const row = (await ds.query(`SELECT "sendState", "attempts", "activeTokenId", "claimedAt", "nextAttemptAt" FROM "password_reset_request" WHERE "email" = 'owner@test.local'`))[0];
    expect(row.sendState).toBeNull();
    expect(row.attempts).toBe(0);
    expect(row.activeTokenId).toBeNull();
    expect(row.claimedAt).toBeNull();
    expect(Number(row.nextAttemptAt)).toBeGreaterThanOrEqual(t0 + 4.9 * 60_000);
    const live = await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset" WHERE "usedAt" IS NULL`);
    expect(live[0].n).toBe(0); // the minted-but-unsent token is dead
    expect(service.mailerHealth()?.state).toBe('token_dead');
  }, 30000);

  it('repeated cold starts do not re-claim or call the provider again while the pause lasts', async () => {
    const before = fetchCalls;
    for (let i = 0; i < 5; i++) {
      current = coldStart(); // fresh process: no memory of the dead state
      expect(await service.drainResetDeliveries()).toEqual({ sent: 0, processed: 0 });
    }
    expect(fetchCalls).toBe(before);
    const row = (await app.get(DataSource).query(`SELECT "attempts" FROM "password_reset_request" WHERE "email" = 'owner@test.local'`))[0];
    expect(row.attempts).toBe(0);
  }, 30000);

  it('the scheduled drain endpoint fails loudly (503 + health) while the token is dead; anonymous answers stay uniform', async () => {
    const ds = app.get(DataSource);
    await ds.query(`UPDATE "password_reset_request" SET "nextAttemptAt" = $1`, [Date.now() - 1000]); // pause elapsed
    current = coldStart();
    const r = await drainHttp();
    expect(r.status).toBe(503);
    const body = await r.json();
    expect(body.mailer.state).toBe('token_dead');
    expect(JSON.stringify(body)).not.toContain('invalid_grant_secret');
    const anon = await fetch(`${base}/api/auth/forgot-password`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-client-ip': '10.1.1.1' }, body: JSON.stringify({ email: 'nobody@test.local' }) });
    expect([204, 401]).toContain(anon.status); // unchanged uniform behavior (401 only when the trusted-ingress gate is on)
  }, 30000);

  it('after the credential is fixed the same request is delivered (nothing was lost or burned)', async () => {
    const ds = app.get(DataSource);
    mode = 'ok';
    current = coldStart();
    await ds.query(`UPDATE "password_reset_request" SET "nextAttemptAt" = $1`, [Date.now() - 1000]);
    expect(await service.drainResetDeliveries()).toEqual({ sent: 1, processed: 1 });
    const left = await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset_request" WHERE "email" = 'owner@test.local'`);
    expect(left[0].n).toBe(0);
    const live = await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset" WHERE "usedAt" IS NULL AND "sentAt" IS NOT NULL`);
    expect(live[0].n).toBe(1); // exactly one live emailed token
  }, 30000);

  const swapTo = (fn: () => Promise<void>) => {
    current = { sendPasswordReset: fn, unavailable: () => false } as unknown as PasswordResetMailer;
  };
  const rowOf = async () => (await app.get(DataSource).query(`SELECT "sendState", "attempts", "activeTokenId", "nextAttemptAt" FROM "password_reset_request" WHERE "email" = 'owner@test.local'`))[0];
  const reset = async () => {
    const ds = app.get(DataSource);
    await ds.query(`DELETE FROM "password_reset_request"`);
    await ds.query(`UPDATE "password_reset" SET "usedAt" = COALESCE("usedAt", 1), "createdAt" = 1`);
    await service.requestPasswordReset('owner@test.local');
  };

  it('AMBIGUOUS failures get NO refund: a timeout/5xx-class error (transient kind or a plain Error) leaves the row uncertain, attempt counted, token still stored', async () => {
    for (const make of [() => new MailSendError('transient', 'gmail send timeout'), () => new Error('socket hang up')]) {
      await reset();
      swapTo(async () => { throw make(); });
      await service.drainResetDeliveries();
      const row = await rowOf();
      expect(row.sendState).toBe('uncertain');
      expect(row.attempts).toBe(1);
      expect(row.activeTokenId).not.toBeNull();
    }
  }, 30000);

  it('rate_limited (certainly rejected): refunded, pushed out by the provider pause, not by the 5 minute default', async () => {
    await reset();
    swapTo(async () => { throw new MailSendError('rate_limited', 'daily quota', 45 * 60_000); });
    const t0 = Date.now();
    await service.drainResetDeliveries();
    const row = await rowOf();
    expect(row.sendState).toBeNull();
    expect(row.attempts).toBe(0);
    expect(Number(row.nextAttemptAt)).toBeGreaterThanOrEqual(t0 + 44 * 60_000);
  }, 30000);

  it('a rejection recorded AFTER an earlier uncertain attempt refunds only the current attempt', async () => {
    await reset();
    swapTo(async () => { throw new Error('timeout'); });
    await service.drainResetDeliveries(); // attempt 1: uncertain
    await app.get(DataSource).query(`UPDATE "password_reset_request" SET "nextAttemptAt" = $1`, [Date.now() - 1000]);
    swapTo(async () => { throw new MailSendError('token_dead', 'revoked'); });
    await service.drainResetDeliveries(); // attempt 2: certainly rejected, refunded
    const row = await rowOf();
    expect(row.attempts).toBe(1); // the earlier ambiguous attempt stays counted
    expect(row.sendState).toBeNull();
    const live = await app.get(DataSource).query(`SELECT COUNT(*)::int AS n FROM "password_reset" WHERE "usedAt" IS NULL`);
    expect(live[0].n).toBe(0); // no live token for either unsent or possibly-sent attempt
  }, 30000);

  describe('send-phase auth/permission answers fail closed (no refund, no retire) with a durable pause', () => {
    const ds = () => app.get(DataSource);
    const ctl = async (k: string) => (await ds().query(`SELECT "value" FROM "auth_control" WHERE "key" = $1`, [k]))[0]?.value as string | undefined;
    const ctlKeys = [`"key" IN ('mailer_block','mailer_health')`];
    let provider = 0;
    let credential = 'one';
    const sendFails = (kind: 'token_dead' | 'rate_limited') => {
      current = {
        sendPasswordReset: async () => {
          provider += 1;
          throw new MailSendError(kind, 'forbidden', kind === 'rate_limited' ? 30 * 60_000 : undefined, true);
        },
        unavailable: () => false,
        credentialId: () => credential,
        health: () => ({ provider: 'fake', state: 'ok', pausedUntil: null, failures: {}, lastError: null }),
      } as unknown as PasswordResetMailer;
    };

    it('403-class send error: attempt kept, token kept (uncertain), durable pause, status visible, cold starts do not re-call the provider', async () => {
      await ds().query(`DELETE FROM "auth_control" WHERE ${ctlKeys[0]}`);
      await reset();
      provider = 0;
      sendFails('token_dead');
      await service.drainResetDeliveries();
      expect(provider).toBe(1);
      const row = await rowOf();
      expect(row.sendState).toBe('uncertain');
      expect(row.attempts).toBe(1);
      expect(row.activeTokenId).not.toBeNull();
      const block = JSON.parse((await ctl('mailer_block'))!);
      expect(block.until).toBeGreaterThan(Date.now() + 14 * 60_000);
      await ds().query(`UPDATE "password_reset_request" SET "nextAttemptAt" = $1`, [Date.now() - 1000]);
      for (let i = 0; i < 5; i += 1) {
        sendFails('token_dead'); // brand-new instance each time
        await service.drainResetDeliveries();
      }
      expect(provider).toBe(1); // the pause is durable; the request was not burned further
      expect((await rowOf()).attempts).toBe(1);
      const status = await service.mailerStatus();
      expect(status.state).toBe('token_dead');
      const r = await fetch(`${base}/api/internal/mailer-status`, { method: 'POST', headers: { 'x-internal-key': KEY } });
      expect((await r.json()).state).toBe('token_dead');
      expect((await fetch(`${base}/api/internal/mailer-status`, { method: 'POST' })).status).toBe(401);
      // the scheduled drain fails loudly from the DURABLE record even on a cold instance with a healthy-looking mailer
      provider = 0;
      current = { sendPasswordReset: async () => { provider += 1; }, unavailable: () => false, credentialId: () => 'one', health: () => ({ provider: 'fake', state: 'ok', pausedUntil: null, failures: {}, lastError: null }) } as unknown as PasswordResetMailer; // healthy-looking cold instance, same credential
      expect((await drainHttp()).status).toBe(503);
      expect(provider).toBe(0); // and it did not send: the durable pause held
    }, 30000);

    it('the pause lifts when the credential changes, and a successful send records ok', async () => {
      credential = 'two';
      mode = 'ok';
      current = coldStart(); // credentialId differs from the one recorded in the block
      await ds().query(`UPDATE "password_reset_request" SET "nextAttemptAt" = $1`, [Date.now() - 1000]);
      const out = await service.drainResetDeliveries();
      expect(out.sent).toBe(1);
      expect((await service.mailerStatus()).state).toBe('ok');
      expect(await ctl('mailer_block')).toBeUndefined();
    }, 30000);

    it('rate-limited send answer: pause equals the provider window, attempt not refunded', async () => {
      await ds().query(`DELETE FROM "auth_control" WHERE ${ctlKeys[0]}`);
      await reset();
      sendFails('rate_limited');
      const t0 = Date.now();
      await service.drainResetDeliveries();
      const row = await rowOf();
      expect(row.sendState).toBe('uncertain');
      expect(row.attempts).toBe(1);
      expect(JSON.parse((await ctl('mailer_block'))!).until).toBeGreaterThanOrEqual(t0 + 29 * 60_000);
    }, 30000);

    describe('inline bounded drain inside forgot-password (fixed window, uniform answer)', () => {
      const WINDOW = 3500;
      let ip = 0;
      const forgot = async (email: string, abortAfterMs?: number) => {
        const ctrl = new AbortController();
        const t = Date.now();
        if (abortAfterMs) setTimeout(() => ctrl.abort(), abortAfterMs);
        const res = await fetch(`${base}/api/auth/forgot-password`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-internal-key': KEY, 'x-client-ip': `10.7.${(ip += 1)}.1` },
          body: JSON.stringify({ email }),
          signal: ctrl.signal,
        }).catch(() => null);
        return { status: res?.status ?? 0, ms: Date.now() - t };
      };
      const liveSent = async () => (await ds().query(`SELECT COUNT(*)::int AS n FROM "password_reset" WHERE "usedAt" IS NULL AND "sentAt" IS NOT NULL`))[0].n as number;
      const clean = async () => {
        await ds().query(`DELETE FROM "password_reset_request"`);
        await ds().query(`DELETE FROM "auth_control" WHERE ${ctlKeys[0]}`);
        await ds().query(`UPDATE "password_reset" SET "usedAt" = COALESCE("usedAt", 1), "createdAt" = 1`);
      };
      beforeAll(() => { process.env['RESET_INLINE_WINDOW_MS'] = String(WINDOW); });
      afterAll(() => { process.env['RESET_INLINE_WINDOW_MS'] = '0'; });

      it('registered and unknown emails: same 204, same wall time (fixed window), registered one is delivered inline', async () => {
        await clean(); mode = 'ok'; current = coldStart();
        const unknown = await forgot('ghost@test.local');
        const known = await forgot('owner@test.local');
        expect([unknown.status, known.status]).toEqual([204, 204]);
        expect(unknown.ms).toBeGreaterThanOrEqual(WINDOW - 100);
        expect(Math.abs(unknown.ms - known.ms)).toBeLessThan(400);
        expect(await liveSent()).toBe(1);
      }, 30000);

      it('a provider error inside the inline drain does not change the answer or its timing', async () => {
        await clean(); sendFails('rate_limited');
        const r = await forgot('owner@test.local');
        expect(r.status).toBe(204);
        expect(r.ms).toBeGreaterThanOrEqual(WINDOW - 100);
        expect(r.ms).toBeLessThan(WINDOW + 600);
      }, 30000);

      it('client abort (tab closed) mid-window: the server still finishes persist + drain, delivery is not lost', async () => {
        await clean(); mode = 'ok'; current = coldStart();
        const r = await forgot('owner@test.local', 300);
        expect(r.status).toBe(0); // the caller went away
        await new Promise((res) => setTimeout(res, WINDOW + 500));
        expect(await liveSent()).toBe(1);
      }, 30000);

      it('global bound: above 60 requests in the current minute (counted even when the email is not admitted), the inline drain and its wait are skipped for any email; nothing is lost', async () => {
        await clean(); mode = 'ok'; current = coldStart();
        await ds().query(`INSERT INTO "auth_control" ("key","value") VALUES ('inline_drain_rate', $1) ON CONFLICT ("key") DO UPDATE SET "value" = $1`, [`${Math.floor(Date.now() / 60_000)}:60`]);
        const known = await forgot('owner@test.local');
        const unknown = await forgot('ghost2@test.local');
        expect([known.status, unknown.status]).toEqual([204, 204]);
        expect(Math.max(known.ms, unknown.ms)).toBeLessThan(WINDOW - 400);
        expect(await liveSent()).toBe(0); // not delivered inline; the row is queued for the scheduler
        expect((await ds().query(`SELECT COUNT(*)::int AS n FROM "password_reset_request" WHERE "email" = 'owner@test.local'`))[0].n).toBe(1);
        await ds().query(`DELETE FROM "auth_control" WHERE "key" = 'inline_drain_rate'`);
      }, 30000);

      it('a repeated address beyond the per-email queue cap still counts toward the global bound', async () => {
        await clean();
        await ds().query(`DELETE FROM "auth_control" WHERE "key" = 'inline_drain_rate'`);
        await ds().query(`INSERT INTO "password_reset_request" ("email", "expiresAt", "nextAttemptAt") SELECT 'repeat@test.local', $1, $2 FROM generate_series(1, 3)`, [Date.now() + 600000, Date.now() + 3600000]);
        await forgot('repeat@test.local'); // not admitted (cap reached) but counted
        const v = (await ds().query(`SELECT "value" FROM "auth_control" WHERE "key" = 'inline_drain_rate'`))[0].value as string;
        expect(v.endsWith(':1')).toBe(true);
        expect((await ds().query(`SELECT COUNT(*)::int AS n FROM "password_reset_request" WHERE "email" = 'repeat@test.local'`))[0].n).toBe(3);
        await ds().query(`DELETE FROM "password_reset_request" WHERE "email" = 'repeat@test.local'`);
      }, 30000);
    });
  });
});
