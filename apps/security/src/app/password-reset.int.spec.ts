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
import { MAILER } from './mailer';
import { createHash } from 'crypto';
import { hashPassword, hashToken } from './auth.helpers';

const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

d('שחזור סיסמה במייל מול PostgreSQL', () => {
  const schema = `resettest_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  let app: INestApplication;
  let service: SecurityService;
  let base: string;
  const KEY = 'test-internal-key-test-internal-key';
  const APP_BASE = 'https://app.test';
  const sent: { to: string; url: string }[] = [];
  let failAll = false;
  let failures = 0;
  let sendDelayMs = 0;
  let sendAttempts = 0;
  let holdSend: Promise<void> | null = null;
  let releaseSend: (() => void) | null = null;
  const mailer = {
    async sendPasswordReset(to: string, u: string) {
      sendAttempts += 1;
      if (holdSend) await holdSend;
      if (sendDelayMs) await new Promise((r) => setTimeout(r, sendDelayMs));
      if (failAll) { failures += 1; throw new Error('provider down'); }
      failures = 0;
      sent.push({ to, url: u });
    },
    unavailable: () => failures >= 3,
  };
  const drain = () => service.drainResetDeliveries();

  // Distinct client IPs per test: the per-client limiters stay isolated between cases.
  let ipCounter = 0;
  const ip = () => `10.9.8.${ipCounter++}`;
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-internal-key': KEY, 'x-client-ip': ip(), ...headers }, body: JSON.stringify(body) });
  const anonPost = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

  const extractToken = (u: string) => new URL(u).searchParams.get('token')!;

  beforeAll(async () => {
    process.env['INTERNAL_KEY'] = KEY;
    process.env['APP_BASE_URL'] = APP_BASE;
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`CREATE SCHEMA "${schema}"`);
    await c.end();
    const mod = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot(buildSecurityDataSourceOptions({ ...process.env, DB_SCHEMA: schema })),
        TypeOrmModule.forFeature(ALL_SECURITY_ENTITIES),
      ],
      controllers: [SecurityAuthController, InternalController],
      providers: [SecurityService, { provide: MAILER, useValue: mailer }],
    }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
    await app.listen(0);
    base = await app.getUrl();
    service = app.get(SecurityService);
  }, 60000);

  afterAll(async () => {
    await app?.close();
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await c.end();
  });

  it('בלי מפתח פנימי: כל נקודות הקצה סגורות, גם נקודת ה-drain', async () => {
    expect((await anonPost('/api/auth/forgot-password', { email: 'lost@test.local' })).status).toBe(401);
    expect((await anonPost('/api/auth/reset-password', { token: 't'.repeat(30), newPassword: 'newpass99' })).status).toBe(401);
    expect((await anonPost('/api/auth/forgot-password', { email: 'lost@test.local' }, { 'x-internal-key': 'wrong' })).status).toBe(401);
    expect((await anonPost('/api/internal/drain-resets', {})).status).toBe(401);
    const ok = await post('/api/internal/drain-resets', {});
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ sent: 0, processed: 0 });
  }, 30000);

  it('נתיב הבקשה זהה לכל אימייל: רישום תור בלבד - בלי שאילתת חשבון, בלי טוקן, בלי ספק', async () => {
    const ds = app.get(DataSource);
    const attemptsBefore = sendAttempts;
    // Registered and unregistered emails get the same fast 204, and NEITHER touches the
    // provider, mints a token, or looks up an account on the request path.
    const knownStart = Date.now();
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('uniform@test.local', $1)`, [hashPassword('whatever1')]);
    const known = await post('/api/auth/forgot-password', { email: 'uniform@test.local' });
    const knownMs = Date.now() - knownStart;
    const unknownStart = Date.now();
    const unknown = await post('/api/auth/forgot-password', { email: 'ghost@test.local' });
    const unknownMs = Date.now() - unknownStart;
    expect(known.status).toBe(204);
    expect(unknown.status).toBe(204);
    expect(knownMs).toBeLessThan(500);
    expect(unknownMs).toBeLessThan(500);
    expect(sendAttempts).toBe(attemptsBefore);
    expect(((await ds.query('SELECT COUNT(*)::int AS n FROM "password_reset"')) as { n: number }[])[0]!.n).toBe(0);
    // Both requests sit in the same durable queue.
    const queued = (await ds.query('SELECT "email" FROM "password_reset_request" ORDER BY "email"')) as { email: string }[];
    expect(queued.map((r) => r.email)).toEqual(['ghost@test.local', 'uniform@test.local']);
    // The drain does the divergent work off-path: the unknown request vanishes without a send,
    // the known one gets its token and email.
    await drain();
    expect(sent.length).toBe(1);
    expect(sent[0]!.to).toBe('uniform@test.local');
    expect(((await ds.query('SELECT COUNT(*)::int AS n FROM "password_reset_request"')) as { n: number }[])[0]!.n).toBe(0);
    expect(((await ds.query('SELECT COUNT(*)::int AS n FROM "password_reset"')) as { n: number }[])[0]!.n).toBe(1);
  }, 30000);

  it('זרימה מלאה: מייל עם קישור, טוקן נשמר כגיבוב בלבד, איפוס מצליח ומבטל סשנים, והטוקן חד-פעמי', async () => {
    const ds = app.get(DataSource);
    // A user who must still replace the admin's temporary password and lost it: recovery must clear the flag.
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash", "mustChangePassword") VALUES ('lost@test.local', $1, true)`, [hashPassword('oldpass12')]);

    const login = await post('/api/auth/login', { email: 'lost@test.local', password: 'oldpass12' });
    expect(login.status).toBe(200);
    const { token: sessionToken } = (await login.json()) as { token: string };

    const forgot = await post('/api/auth/forgot-password', { email: 'Lost@Test.local' });
    expect(forgot.status).toBe(204);
    await drain();
    expect(sent.length).toBe(2);
    expect(sent[1]!.to).toBe('lost@test.local');
    const link = new URL(sent[1]!.url);
    expect(link.origin).toBe(APP_BASE);
    expect(link.pathname).toBe('/reset-password');
    const token = link.searchParams.get('token')!;

    const stored = (await ds.query('SELECT "tokenHash", "usedAt", "sentAt" FROM "password_reset" ORDER BY "id" DESC LIMIT 1')) as { tokenHash: string; usedAt: number | null; sentAt: number | null }[];
    expect(stored[0]!.tokenHash).toBe(hashToken(token));
    expect(stored[0]!.tokenHash).not.toBe(token);
    expect(stored[0]!.usedAt).toBeNull();
    expect(stored[0]!.sentAt).not.toBeNull();

    // Wrong token: rejected without touching the password.
    expect((await post('/api/auth/reset-password', { token: `wrong-${'a'.repeat(40)}`, newPassword: 'hacked123' })).status).toBe(400);

    const reset = await post('/api/auth/reset-password', { token, newPassword: 'newpass99' });
    expect(reset.status).toBe(204);

    // Old password dead, new password works, forced-change flag cleared.
    expect((await post('/api/auth/login', { email: 'lost@test.local', password: 'oldpass12' })).status).toBe(401);
    const relogin = await post('/api/auth/login', { email: 'lost@test.local', password: 'newpass99' });
    expect(relogin.status).toBe(200);
    const { user } = (await relogin.json()) as { user: { mustChangePassword: boolean } };
    expect(user.mustChangePassword).toBe(false);

    // The session issued before the reset was revoked.
    const introspect = await post('/api/internal/introspect', { token: sessionToken }, { 'x-internal-key': KEY });
    expect(introspect.status).toBe(401);

    // The token is single-use.
    expect((await post('/api/auth/reset-password', { token, newPassword: 'again1234' })).status).toBe(400);
  }, 60000);

  it('מיציאה בו-זמנית של אותו טוקן: בדיוק אחת מצליחה', async () => {
    await post('/api/auth/forgot-password', { email: 'lost@test.local' });
    await drain();
    const token = extractToken(sent[sent.length - 1]!.url);
    const [a, b] = await Promise.all([
      post('/api/auth/reset-password', { token, newPassword: 'race-one-1' }),
      post('/api/auth/reset-password', { token, newPassword: 'race-two-2' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([204, 400]);
    // Exactly one of the racing passwords survived.
    const one = await post('/api/auth/login', { email: 'lost@test.local', password: 'race-one-1' });
    const two = await post('/api/auth/login', { email: 'lost@test.local', password: 'race-two-2' });
    expect([one.status, two.status].sort()).toEqual([200, 401]);
    // Restore a known password for later tests.
    await post('/api/auth/forgot-password', { email: 'lost@test.local' });
    await drain();
    const t2 = extractToken(sent[sent.length - 1]!.url);
    expect((await post('/api/auth/reset-password', { token: t2, newPassword: 'newpass99' })).status).toBe(204);
  }, 60000);

  it('שינוי סיסמה מזדהה מבטל קישורי שחזור פתוחים', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('change@test.local', $1)`, [hashPassword('before-123')]);
    const login = await post('/api/auth/login', { email: 'change@test.local', password: 'before-123' });
    const { token: sessionToken } = (await login.json()) as { token: string };

    expect((await post('/api/auth/forgot-password', { email: 'change@test.local' })).status).toBe(204);
    await drain();
    const token = extractToken(sent[sent.length - 1]!.url);

    const change = await post('/api/auth/change-password', { currentPassword: 'before-123', newPassword: 'after-1234' }, { 'x-session-token': sessionToken });
    expect(change.status).toBe(204);

    // The outstanding reset link is dead.
    expect((await post('/api/auth/reset-password', { token, newPassword: 'reset-9999' })).status).toBe(400);
    // The changing session stayed valid.
    expect((await post('/api/internal/introspect', { token: sessionToken }, { 'x-internal-key': KEY })).status).toBe(200);
  }, 60000);

  it('שינוי לאותה סיסמה נדחה ולא מבטל דבר: קישור השחזור והסשן נשארים בחיים', async () => {
    const login = await post('/api/auth/login', { email: 'change@test.local', password: 'after-1234' });
    const { token: sessionToken } = (await login.json()) as { token: string };
    expect((await post('/api/auth/forgot-password', { email: 'change@test.local' })).status).toBe(204);
    await drain();
    const token = extractToken(sent[sent.length - 1]!.url);

    const change = await post('/api/auth/change-password', { currentPassword: 'after-1234', newPassword: 'after-1234' }, { 'x-session-token': sessionToken });
    expect(change.status).toBe(400);

    // Nothing was fenced: the reset link still redeems and other sessions survived.
    expect((await post('/api/auth/reset-password', { token, newPassword: 'after-5678' })).status).toBe(204);
    const relogin = await post('/api/auth/login', { email: 'change@test.local', password: 'after-5678' });
    expect(relogin.status).toBe(200);
  }, 60000);

  it('סשן שבוטל לא יכול לשנות סיסמה, גם עם הסיסמה הנוכחית הנכונה', async () => {
    const login = await post('/api/auth/login', { email: 'change@test.local', password: 'after-5678' });
    const { token: sessionToken } = (await login.json()) as { token: string };
    expect((await post('/api/auth/logout', {}, { 'x-session-token': sessionToken })).status).toBe(204);
    // The revocation is re-checked inside the write lock: correct current password does not help.
    expect((await post('/api/auth/change-password', { currentPassword: 'after-5678', newPassword: 'stale-9999' }, { 'x-session-token': sessionToken })).status).toBe(401);
    expect((await post('/api/auth/login', { email: 'change@test.local', password: 'stale-9999' })).status).toBe(401);
    expect((await post('/api/auth/login', { email: 'change@test.local', password: 'after-5678' })).status).toBe(200);
  }, 60000);

  it('טוקן מורשה ישן מת אחרי שינוי סיסמה - רשום או לא, כולל גבול השוויון', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('fence@test.local', $1)`, [hashPassword('before-123')]);
    const [{ id }] = (await ds.query(`SELECT "id" FROM "app_user" WHERE "email" = 'fence@test.local'`)) as { id: number }[];
    const legacyHash = createHash('sha256').update(`legacy-${id}`).digest('hex');

    // Migration compatibility: before any password change, an iat-less legacy token still exchanges...
    const first = await post('/api/internal/exchange', { userId: id, legacyTokenHash: legacyHash }, { 'x-internal-key': KEY });
    expect(first.status).toBe(200);
    // ...and a recorded token replays idempotently while its minted session lives.
    const replay = await post('/api/internal/exchange', { userId: id, legacyTokenHash: legacyHash }, { 'x-internal-key': KEY });
    expect(replay.status).toBe(200);
    expect(((await replay.json()) as { reused?: unknown }).reused).toBeTruthy();

    // Password reset fences every legacy token minted at or before it, recorded or not.
    expect((await post('/api/auth/forgot-password', { email: 'fence@test.local' })).status).toBe(204);
    await drain();
    const token = extractToken(sent[sent.length - 1]!.url);
    expect((await post('/api/auth/reset-password', { token, newPassword: 'after-1234' })).status).toBe(204);
    const [{ passwordChangedAt: rawChangedAt }] = (await ds.query(`SELECT "passwordChangedAt" FROM "app_user" WHERE "id" = $1`, [id])) as { passwordChangedAt: string }[];
    const changedAt = Number(rawChangedAt);
    expect(changedAt).toBeGreaterThan(0);

    const h = (label: string) => createHash('sha256').update(`legacy-${id}-${label}`).digest('hex');
    // The recorded token is dead too: replay after the change is rejected, not 'reused'.
    expect((await post('/api/internal/exchange', { userId: id, legacyTokenHash: legacyHash }, { 'x-internal-key': KEY })).status).toBe(401);
    // Unrecorded, never-exchanged cookie: dead with or without an issuance time.
    expect((await post('/api/internal/exchange', { userId: id, legacyTokenHash: h('old') }, { 'x-internal-key': KEY })).status).toBe(401);
    expect((await post('/api/internal/exchange', { userId: id, legacyTokenHash: h('older'), legacyIat: changedAt - 1000 }, { 'x-internal-key': KEY })).status).toBe(401);
    // Deliberate equality boundary: minted at exactly the fence millisecond - cannot be proven after, so dead.
    expect((await post('/api/internal/exchange', { userId: id, legacyTokenHash: h('equal'), legacyIat: changedAt }, { 'x-internal-key': KEY })).status).toBe(401);
    // A legacy token minted strictly AFTER the change (reverse-cutover window) still exchanges.
    const fresh = await post('/api/internal/exchange', { userId: id, legacyTokenHash: h('new'), legacyIat: changedAt + 60_000 }, { 'x-internal-key': KEY });
    expect(fresh.status).toBe(200);
  }, 60000);

  it('טוקן שפג תוקפו נדחה', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('exp@test.local', $1)`, [hashPassword('whatever1')]);
    const [{ id }] = (await ds.query(`SELECT "id" FROM "app_user" WHERE "email" = 'exp@test.local'`)) as { id: number }[];
    const token = 'expired-token-expired-token-expired-token';
    await ds.query(`INSERT INTO "password_reset" ("userId", "tokenHash", "expiresAt") VALUES ($1, $2, $3)`, [id, hashToken(token), Date.now() - 1000]);
    expect((await post('/api/auth/reset-password', { token, newPassword: 'newpass99' })).status).toBe(400);
  }, 30000);

  it('בקשות חוזרות: ה-drain שולח מייל אחד בלבד לחלון הקירור', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('cool@test.local', $1)`, [hashPassword('whatever1')]);
    const before = sent.length;
    expect((await post('/api/auth/forgot-password', { email: 'cool@test.local' })).status).toBe(204);
    expect((await post('/api/auth/forgot-password', { email: 'cool@test.local' })).status).toBe(204);
    // Both requests queued; the drain sends exactly one email and consumes both.
    expect(((await ds.query('SELECT COUNT(*)::int AS n FROM "password_reset_request"')) as { n: number }[])[0]!.n).toBe(2);
    await drain();
    expect(sent.length).toBe(before + 1);
    expect(((await ds.query('SELECT COUNT(*)::int AS n FROM "password_reset_request"')) as { n: number }[])[0]!.n).toBe(0);
    expect(((await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset" r JOIN "app_user" u ON u."id" = r."userId" WHERE r."usedAt" IS NULL AND u."email" = 'cool@test.local'`)) as { n: number }[])[0]!.n).toBe(1);
  }, 30000);

  it('ספק איטי לא נוגע בנתיב הבקשה: 204 מיידי, והשליחה מתרחשת ב-drain', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('slow@test.local', $1)`, [hashPassword('whatever1')]);
    sendDelayMs = 1500;
    try {
      const start = Date.now();
      expect((await post('/api/auth/forgot-password', { email: 'slow@test.local' })).status).toBe(204);
      expect(Date.now() - start).toBeLessThan(500);
      // The slow provider is only ever awaited by the internal drain, inside its own invocation.
      const before = sent.length;
      await drain();
      expect(sent.length).toBe(before + 1);
      expect(sent[sent.length - 1]!.to).toBe('slow@test.local');
    } finally {
      sendDelayMs = 0;
    }
  }, 30000);

  it('כשלון שליחה: התוצאה נרשמת כלא-ודאית עם קישור לטוקן, וה-drain הבא מכבד אותו ושולח חדש', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('fail@test.local', $1)`, [hashPassword('whatever1')]);
    failAll = true;
    expect((await post('/api/auth/forgot-password', { email: 'fail@test.local' })).status).toBe(204);
    // One queue item per call: exactly one failed attempt is accounted.
    await service.drainResetDeliveries(1);
    failAll = false;
    // The outcome is UNCERTAIN, not "unsent": the token stays stored and linked to the request,
    // the request survives unclaimed with a backoff, and nothing is invalidated on a guess.
    const rows = (await ds.query(`SELECT "usedAt", "deliveryAttempts" FROM "password_reset" ORDER BY "id" DESC LIMIT 1`)) as { usedAt: number | null; deliveryAttempts: number }[];
    expect(rows[0]!.usedAt).toBeNull();
    expect(rows[0]!.deliveryAttempts).toBe(1);
    const queued = (await ds.query(`SELECT "attempts", "claimedAt", "sendState", "activeTokenId", "nextAttemptAt" FROM "password_reset_request"`)) as {
      attempts: number;
      claimedAt: number | null;
      sendState: string | null;
      activeTokenId: number | null;
      nextAttemptAt: number;
    }[];
    expect(queued.length).toBe(1);
    expect(queued[0]!.attempts).toBe(1);
    expect(queued[0]!.claimedAt).toBeNull();
    expect(queued[0]!.sendState).toBe('uncertain');
    expect(queued[0]!.activeTokenId).not.toBeNull();
    expect(Number(queued[0]!.nextAttemptAt)).toBeGreaterThan(Date.now());
    // Next drain (provider healed): the old token is retired atomically with the replacement
    // mint, and a FRESH token is emailed.
    await ds.query(`UPDATE "password_reset_request" SET "nextAttemptAt" = 1`);
    const before = sent.length;
    const result = await drain();
    expect(result.sent).toBe(1);
    expect(sent.length).toBe(before + 1);
    expect(sent[sent.length - 1]!.to).toBe('fail@test.local');
    const retired = (await ds.query(`SELECT "usedAt" FROM "password_reset" WHERE "id" = $1`, [queued[0]!.activeTokenId])) as { usedAt: number | null }[];
    expect(retired[0]!.usedAt).not.toBeNull();
    const freshToken = extractToken(sent[sent.length - 1]!.url);
    expect((await post('/api/auth/reset-password', { token: freshToken, newPassword: 'newpass99' })).status).toBe(204);
    expect(((await ds.query('SELECT COUNT(*)::int AS n FROM "password_reset_request"')) as { n: number }[])[0]!.n).toBe(0);
  }, 60000);

  it('תקלה מתמשכת: אחרי שלושה סבבי כשלון הבקשה נזרקת עם הטוקן האחרון מכובד, ובמהלכם ה-204 ללקוח לא משתנה', async () => {
    failAll = true;
    expect((await post('/api/auth/forgot-password', { email: 'change@test.local' })).status).toBe(204);
    // One item per call: three failed delivery rounds spend the attempt budget (backoff is
    // fast-forwarded between rounds, as a real schedule would wait it out).
    for (let i = 0; i < 3; i++) {
      await service.drainResetDeliveries(1);
      await app.get(DataSource).query(`UPDATE "password_reset_request" SET "nextAttemptAt" = 1`);
    }
    failAll = false;
    const ds = app.get(DataSource);
    // The request spent its attempt budget and was dropped together with its last token. No
    // live token, no email, no orphan hash.
    expect(((await ds.query('SELECT COUNT(*)::int AS n FROM "password_reset_request"')) as { n: number }[])[0]!.n).toBe(0);
    expect(((await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset" r JOIN "app_user" u ON u."id" = r."userId" WHERE r."usedAt" IS NULL AND u."email" = 'change@test.local'`)) as { n: number }[])[0]!.n).toBe(0);
    // Breaker window elapsed (the real mailer self-heals after its reset window; the stub is
    // failure-count based, so heal it explicitly): a fresh request delivers on the next drain.
    failures = 0;
    expect((await post('/api/auth/forgot-password', { email: 'change@test.local' })).status).toBe(204);
    const before = sent.length;
    await drain();
    expect(sent.length).toBe(before + 1);
  }, 60000);

  it('מפסק פתוח: ה-drain נעצר בלי לזרוק דבר, והבקשות מחכות לסבב הבא - התשובות נשארות 204', async () => {
    const ds = app.get(DataSource);
    failures = 3; // breaker open
    try {
      expect(mailer.unavailable()).toBe(true);
      expect((await post('/api/auth/forgot-password', { email: 'lost@test.local' })).status).toBe(204);
      expect((await post('/api/auth/forgot-password', { email: 'ghost@test.local' })).status).toBe(204);
      // Drain during the outage: nothing claimed, nothing sent, nothing lost.
      const attemptsBefore = sendAttempts;
      expect(await drain()).toEqual({ sent: 0, processed: 0 });
      expect(sendAttempts).toBe(attemptsBefore);
      expect(((await ds.query('SELECT COUNT(*)::int AS n FROM "password_reset_request" WHERE "claimedAt" IS NULL')) as { n: number }[])[0]!.n).toBe(2);
      // Breaker closed: the next drain delivers the queued known request and consumes the unknown one.
      failures = 0;
      const before = sent.length;
      await drain();
      expect(sent.length).toBe(before + 1);
      expect(sent[sent.length - 1]!.to).toBe('lost@test.local');
      expect(((await ds.query('SELECT COUNT(*)::int AS n FROM "password_reset_request"')) as { n: number }[])[0]!.n).toBe(0);
    } finally {
      failures = 0;
    }
  }, 60000);

  it('backoff: כשלון אינו מנסה שוב מיד - הבקשה מחכה לזמן היעד גם בתוך אותה תקופת drain', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('backoff@test.local', $1)`, [hashPassword('whatever1')]);
    failAll = true;
    expect((await post('/api/auth/forgot-password', { email: 'backoff@test.local' })).status).toBe(204);
    await drain(); // round 1: mint + fail -> uncertain, unclaimed, nextAttemptAt in the future
    failAll = false;
    // Immediately afterwards the row is not due: no retry storm inside one drain window.
    expect(await drain()).toEqual({ sent: 0, processed: 0 });
    // Once the backoff elapses (fast-forwarded) the next drain retries with a fresh token.
    await ds.query(`UPDATE "password_reset_request" SET "nextAttemptAt" = 1`);
    const before = sent.length;
    expect((await drain()).sent).toBe(1);
    expect(sent.length).toBe(before + 1);
  }, 60000);

  it('עובד מיושן אחרי reclaim: גדר הבעלות משתקת אותו - שני מיילים, טוקן חי אחד בלבד', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('race-drain@test.local', $1)`, [hashPassword('whatever1')]);
    expect((await post('/api/auth/forgot-password', { email: 'race-drain@test.local' })).status).toBe(204);
    const before = sent.length;
    // Worker A claims, mints and blocks inside the provider call.
    holdSend = new Promise<void>((r) => (releaseSend = r));
    let drainA: Promise<{ sent: number; processed: number }>;
    try {
      drainA = service.drainResetDeliveries();
      const attemptsBefore = sendAttempts;
      for (let i = 0; i < 500 && sendAttempts === attemptsBefore; i++) await sleep(10);
      expect(sendAttempts).toBe(attemptsBefore + 1);
      holdSend = null;
    // A's claim looks stale (crash/timeout): worker B reclaims the row and completes delivery.
    await ds.query(`UPDATE "password_reset_request" SET "claimedAt" = $1, "nextAttemptAt" = 1`, [Date.now() - 200_000]);
    const resultB = await service.drainResetDeliveries();
    expect(resultB.sent).toBe(1);
    // A's provider call finally answers: its fenced bookkeeping must move NOTHING.
    releaseSend!();
    const resultA = await drainA;
    expect(resultA.sent).toBe(0);
    // Two emails exist (A's send could not be un-rung), but exactly ONE live token: B's, minted
    // after A's was retired. A's emailed link is dead.
    expect(sent.length).toBe(before + 2);
    const bToken = extractToken(sent[before]!.url);
    const aToken = extractToken(sent[before + 1]!.url);
    expect((await post('/api/auth/reset-password', { token: bToken, newPassword: 'bravo-1234' })).status).toBe(204);
    expect((await post('/api/auth/reset-password', { token: aToken, newPassword: 'alpha-1234' })).status).toBe(400);
    expect(((await ds.query('SELECT COUNT(*)::int AS n FROM "password_reset_request"')) as { n: number }[])[0]!.n).toBe(0);
      const live = (await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset" r JOIN "app_user" u ON u."id" = r."userId" WHERE r."usedAt" IS NULL AND u."email" = 'race-drain@test.local'`)) as { n: number }[];
      expect(live[0]!.n).toBe(0); // B's token was just redeemed; A's was retired before B minted
    } finally {
      holdSend = null;
      releaseSend?.();
      releaseSend = null;
    }
  }, 60000);

  it('נפילה אחרי יצירת טוקן (prepared): ה-reclaim מכבד את הטוקן היתום ומחליף אותו אטומית', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('crash-mint@test.local', $1)`, [hashPassword('whatever1')]);
    const uid = ((await ds.query(`SELECT "id" FROM "app_user" WHERE "email" = 'crash-mint@test.local'`)) as { id: number }[])[0]!.id;
    const orphanRaw = 'orphan-token-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    const t1 = ((await ds.query(
      `INSERT INTO "password_reset" ("userId", "tokenHash", "expiresAt", "deliveryAttempts") VALUES ($1, $2, $3, 1) RETURNING "id"`,
      [uid, hashToken(orphanRaw), Date.now() + 30 * 60_000],
    )) as { id: number }[])[0]!.id;
    await ds.query(
      `INSERT INTO "password_reset_request" ("email", "expiresAt", "nextAttemptAt", "claimedAt", "claimId", "activeTokenId", "sendState", "attempts")
       VALUES ('crash-mint@test.local', $1, 1, $2, 'crashed-worker', $3, 'prepared', 1)`,
      [Date.now() + 30 * 60_000, Date.now() - 200_000, t1],
    );
    const before = sent.length;
    await drain();
    // Exactly one email, carrying a FRESH token; the orphan is retired, not re-emailed.
    expect(sent.length).toBe(before + 1);
    const t1row = (await ds.query(`SELECT "usedAt" FROM "password_reset" WHERE "id" = $1`, [t1])) as { usedAt: number | null }[];
    expect(t1row[0]!.usedAt).not.toBeNull();
    expect((await post('/api/auth/reset-password', { token: orphanRaw, newPassword: 'orphan-1234' })).status).toBe(400);
    expect((await post('/api/auth/reset-password', { token: extractToken(sent[sent.length - 1]!.url), newPassword: 'fresh-12345' })).status).toBe(204);
    expect(((await ds.query('SELECT COUNT(*)::int AS n FROM "password_reset_request"')) as { n: number }[])[0]!.n).toBe(0);
  }, 60000);

  it('נפילה אחרי קבלת הספק (accepted): ה-reclaim רק משלים רישום - בלי שליחה חוזרת, הטוקן נשאר חי', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('crash-accept@test.local', $1)`, [hashPassword('whatever1')]);
    const uid = ((await ds.query(`SELECT "id" FROM "app_user" WHERE "email" = 'crash-accept@test.local'`)) as { id: number }[])[0]!.id;
    const t1 = ((await ds.query(
      `INSERT INTO "password_reset" ("userId", "tokenHash", "expiresAt", "deliveryAttempts") VALUES ($1, $2, $3, 1) RETURNING "id"`,
      [uid, hashToken('accepted-token-bbbbbbbbbbbbbbbbbbbbbbbbbbbb'), Date.now() + 30 * 60_000],
    )) as { id: number }[])[0]!.id;
    await ds.query(
      `INSERT INTO "password_reset_request" ("email", "expiresAt", "nextAttemptAt", "claimedAt", "claimId", "activeTokenId", "sendState", "attempts")
       VALUES ('crash-accept@test.local', $1, 1, $2, 'crashed-worker', $3, 'accepted', 1)`,
      [Date.now() + 30 * 60_000, Date.now() - 200_000, t1],
    );
    const attemptsBefore = sendAttempts;
    const before = sent.length;
    await drain();
    // The provider is NOT called again and the emailed token is NOT retired: the acceptance was
    // recorded, so only bookkeeping remains.
    expect(sendAttempts).toBe(attemptsBefore);
    expect(sent.length).toBe(before);
    const t1row = (await ds.query(`SELECT "usedAt", "sentAt" FROM "password_reset" WHERE "id" = $1`, [t1])) as { usedAt: number | null; sentAt: number | null }[];
    expect(t1row[0]!.usedAt).toBeNull();
    expect(t1row[0]!.sentAt).not.toBeNull();
    expect(((await ds.query('SELECT COUNT(*)::int AS n FROM "password_reset_request"')) as { n: number }[])[0]!.n).toBe(0);
    // And the delivered link still redeems.
    expect((await post('/api/auth/reset-password', { token: 'accepted-token-bbbbbbbbbbbbbbbbbbbbbbbbbbbb', newPassword: 'accept-1234' })).status).toBe(204);
  }, 60000);

  it('שני drains במקביל: כל בקשה מטופלת בדיוק פעם אחת', async () => {
    const ds = app.get(DataSource);
    for (const n of [1, 2, 3]) {
      await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ($1, $2)`, [`cc${n}@test.local`, hashPassword('whatever1')]);
      expect((await post('/api/auth/forgot-password', { email: `cc${n}@test.local` })).status).toBe(204);
    }
    const before = sent.length;
    const [r1, r2] = await Promise.all([service.drainResetDeliveries(), service.drainResetDeliveries()]);
    expect(r1.sent + r2.sent).toBe(3);
    expect(sent.length).toBe(before + 3);
    expect(new Set(sent.slice(before).map((m) => m.to)).size).toBe(3);
    expect(((await ds.query('SELECT COUNT(*)::int AS n FROM "password_reset_request"')) as { n: number }[])[0]!.n).toBe(0);
    const live = (await ds.query(`SELECT u."email", COUNT(*)::int AS n FROM "password_reset" r JOIN "app_user" u ON u."id" = r."userId" WHERE r."usedAt" IS NULL AND u."email" LIKE 'cc%@test.local' GROUP BY 1`)) as { email: string; n: number }[];
    expect(live.length).toBe(3);
    for (const row of live) expect(row.n).toBe(1);
  }, 60000);

  it('שינוי סיסמה מבטל בקשת שחזור שעוד ממתינה בתור - ה-drain לא שולח דבר אחריו', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('fence-change@test.local', $1)`, [hashPassword('before-123')]);
    const login = await post('/api/auth/login', { email: 'fence-change@test.local', password: 'before-123' });
    const { token: sessionToken } = (await login.json()) as { token: string };
    expect((await post('/api/auth/forgot-password', { email: 'fence-change@test.local' })).status).toBe(204);
    expect(((await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset_request" WHERE "email" = 'fence-change@test.local'`)) as { n: number }[])[0]!.n).toBe(1);
    // The password changes before the drain runs: the queued request must be cancelled.
    expect((await post('/api/auth/change-password', { currentPassword: 'before-123', newPassword: 'after-12345' }, { 'x-session-token': sessionToken })).status).toBe(204);
    expect(((await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset_request" WHERE "email" = 'fence-change@test.local'`)) as { n: number }[])[0]!.n).toBe(0);
    const attemptsBefore = sendAttempts;
    expect(await drain()).toEqual({ sent: 0, processed: 0 });
    expect(sendAttempts).toBe(attemptsBefore);
    expect(((await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset" r JOIN "app_user" u ON u."id" = r."userId" WHERE u."email" = 'fence-change@test.local'`)) as { n: number }[])[0]!.n).toBe(0);
  }, 60000);

  it('איפוס מצליח מבטל בקשות נוספות שממתינות בתור לאותו חשבון', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('reset-fence@test.local', $1)`, [hashPassword('whatever1')]);
    // Fetch a valid link, then queue another request behind it.
    expect((await post('/api/auth/forgot-password', { email: 'reset-fence@test.local' })).status).toBe(204);
    const beforeEmails = sent.length;
    await drain();
    expect(sent.length).toBe(beforeEmails + 1);
    const token = extractToken(sent[sent.length - 1]!.url);
    expect(sent[sent.length - 1]!.to).toBe('reset-fence@test.local');
    expect((await post('/api/auth/forgot-password', { email: 'reset-fence@test.local' })).status).toBe(204);
    expect(((await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset_request" WHERE "email" = 'reset-fence@test.local'`)) as { n: number }[])[0]!.n).toBe(1);
    expect((await post('/api/auth/reset-password', { token, newPassword: 'reset-again-1' })).status).toBe(204);
    expect(((await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset_request" WHERE "email" = 'reset-fence@test.local'`)) as { n: number }[])[0]!.n).toBe(0);
    const before = sent.length;
    await drain();
    expect(sent.length).toBe(before);
  }, 60000);

  it('קליטה חסומה: לכל היותר שלוש בקשות פתוחות לאותו אימייל - והתשובה נשארת 204 זהה', async () => {
    const ds = app.get(DataSource);
    await ds.query(`DELETE FROM "password_reset_request" WHERE "email" = 'cap@test.local'`);
    for (let i = 0; i < 4; i++) expect((await post('/api/auth/forgot-password', { email: 'cap@test.local' })).status).toBe(204);
    expect(((await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset_request" WHERE "email" = 'cap@test.local'`)) as { n: number }[])[0]!.n).toBe(3);
    await ds.query(`DELETE FROM "password_reset_request" WHERE "email" = 'cap@test.local'`);
  }, 30000);

  it('קליטה חסומה גלובלית: תור מלא - בקשות נזרקות בשקט עם 204, והטבלה לא גדלה', async () => {
    const ds = app.get(DataSource);
    await ds.query(`DELETE FROM "password_reset_request"`);
    await ds.query(
      `INSERT INTO "password_reset_request" ("email", "expiresAt", "nextAttemptAt") SELECT 'fill-' || g || '@test.local', $1, 1 FROM generate_series(1, 1000) g`,
      [Date.now() + 30 * 60_000],
    );
    expect((await post('/api/auth/forgot-password', { email: 'over@test.local' })).status).toBe(204);
    expect(((await ds.query('SELECT COUNT(*)::int AS n FROM "password_reset_request"')) as { n: number }[])[0]!.n).toBe(1000);
    await ds.query(`DELETE FROM "password_reset_request"`);
  }, 60000);

  it('בקשה שפג תוקפה נמחקת עם הטוקן המקושר שלה - כלום לא נשלח באיחור', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('ttl@test.local', $1)`, [hashPassword('whatever1')]);
    const uid = ((await ds.query(`SELECT "id" FROM "app_user" WHERE "email" = 'ttl@test.local'`)) as { id: number }[])[0]!.id;
    const t1 = ((await ds.query(
      `INSERT INTO "password_reset" ("userId", "tokenHash", "expiresAt", "deliveryAttempts") VALUES ($1, $2, $3, 1) RETURNING "id"`,
      [uid, hashToken('ttl-token-cccccccccccccccccccccccccccccc'), Date.now() + 30 * 60_000],
    )) as { id: number }[])[0]!.id;
    await ds.query(
      `INSERT INTO "password_reset_request" ("email", "expiresAt", "nextAttemptAt", "activeTokenId", "sendState", "attempts")
       VALUES ('ttl@test.local', $1, 1, $2, 'prepared', 1)`,
      [Date.now() - 1_000, t1],
    );
    const attemptsBefore = sendAttempts;
    await drain();
    expect(sendAttempts).toBe(attemptsBefore);
    expect(((await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset_request" WHERE "email" = 'ttl@test.local'`)) as { n: number }[])[0]!.n).toBe(0);
    const t1row = (await ds.query(`SELECT "usedAt" FROM "password_reset" WHERE "id" = $1`, [t1])) as { usedAt: number | null }[];
    expect(t1row[0]!.usedAt).not.toBeNull();
  }, 60000);

  it('קליטה במרוץ: שמונה בקשות במקביל לאותו אימייל - בדיוק שלוש שורות נקלטות', async () => {
    const ds = app.get(DataSource);
    await ds.query(`DELETE FROM "password_reset_request" WHERE "email" = 'cap-race@test.local'`);
    const statuses = await Promise.all(
      Array.from({ length: 8 }, () => post('/api/auth/forgot-password', { email: 'cap-race@test.local' }).then((r) => r.status)),
    );
    expect(statuses).toEqual(Array(8).fill(204));
    expect(((await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset_request" WHERE "email" = 'cap-race@test.local'`)) as { n: number }[])[0]!.n).toBe(3);
    await ds.query(`DELETE FROM "password_reset_request" WHERE "email" = 'cap-race@test.local'`);
  }, 30000);

  it('ביטול התור בזמן שהעובד ממתין לנעילת החשבון: שום טוקן לא נוצר ושום מייל לא נשלח', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('cancel-wait@test.local', $1)`, [hashPassword('whatever1')]);
    expect((await post('/api/auth/forgot-password', { email: 'cancel-wait@test.local' })).status).toBe(204);
    // An external transaction holds the account row lock (what a password change/reset holds).
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query('BEGIN');
    await c.query(`SELECT "id" FROM "${schema}"."app_user" WHERE "email" = 'cancel-wait@test.local' FOR UPDATE`);
    // The drain claims the row and then blocks waiting for the account lock.
    const drainP = service.drainResetDeliveries();
    await sleep(400);
    // The credential change commits first and cancels the queued request.
    await c.query(`DELETE FROM "${schema}"."password_reset_request" WHERE "email" = 'cancel-wait@test.local'`);
    await c.query('COMMIT');
    await c.end();
    const attemptsBefore = sendAttempts;
    const res = await drainP;
    expect(res.sent).toBe(0);
    expect(sendAttempts).toBe(attemptsBefore);
    // Nothing minted: the guarded ownership transition after the lock wait moved 0 rows.
    expect(((await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset" r JOIN "app_user" u ON u."id" = r."userId" WHERE u."email" = 'cancel-wait@test.local'`)) as { n: number }[])[0]!.n).toBe(0);
  }, 60000);

  it('שני drains במקביל על אותה בקשה בודדת: מייל אחד, טוקן חי אחד', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('single-race@test.local', $1)`, [hashPassword('whatever1')]);
    expect((await post('/api/auth/forgot-password', { email: 'single-race@test.local' })).status).toBe(204);
    const before = sent.length;
    const [r1, r2] = await Promise.all([service.drainResetDeliveries(), service.drainResetDeliveries()]);
    expect(r1.sent + r2.sent).toBe(1);
    expect(sent.length).toBe(before + 1);
    expect(((await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset" r JOIN "app_user" u ON u."id" = r."userId" WHERE r."usedAt" IS NULL AND u."email" = 'single-race@test.local'`)) as { n: number }[])[0]!.n).toBe(1);
    expect(((await ds.query('SELECT COUNT(*)::int AS n FROM "password_reset_request"')) as { n: number }[])[0]!.n).toBe(0);
  }, 60000);

  it('איפוס שממתין לנעילה קורא מחדש את הטוקן אחריה: טוקן שכובד בינתיים נדחה', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('reset-race@test.local', $1)`, [hashPassword('oldpass-12')]);
    const uid = ((await ds.query(`SELECT "id" FROM "app_user" WHERE "email" = 'reset-race@test.local'`)) as { id: number }[])[0]!.id;
    const raw = 'reset-race-token-dddddddddddddddddddddddddddd';
    await ds.query(`INSERT INTO "password_reset" ("userId", "tokenHash", "expiresAt", "deliveryAttempts") VALUES ($1, $2, $3, 1)`, [
      uid,
      hashToken(raw),
      Date.now() + 30 * 60_000,
    ]);
    // An external transaction holds the account row lock (what a drain holds while delivering).
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query('BEGIN');
    await c.query(`SELECT "id" FROM "${schema}"."app_user" WHERE "id" = $1 FOR UPDATE`, [uid]);
    // The reset request arrives, reads the live token, then blocks on the account lock.
    const resetP = post('/api/auth/reset-password', { token: raw, newPassword: 'raced-pass-1' });
    await sleep(400);
    // The "drain" retires the token (replaced by a fresher delivery) and releases the account.
    await c.query(`UPDATE "${schema}"."password_reset" SET "usedAt" = $1 WHERE "userId" = $2 AND "usedAt" IS NULL`, [Date.now(), uid]);
    await c.query('COMMIT');
    await c.end();
    // The reset re-reads the token AFTER the lock: the retired token must NOT be honored.
    expect((await resetP).status).toBe(400);
    expect((await post('/api/auth/login', { email: 'reset-race@test.local', password: 'oldpass-12' })).status).toBe(200);
    expect((await post('/api/auth/login', { email: 'reset-race@test.local', password: 'raced-pass-1' })).status).toBe(401);
  }, 60000);

  it('מפסק פתוח: ניקוי תוקף ושמירה ממשיכים גם בלי זמינות ספק', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('purge-breaker@test.local', $1)`, [hashPassword('whatever1')]);
    const uid = ((await ds.query(`SELECT "id" FROM "app_user" WHERE "email" = 'purge-breaker@test.local'`)) as { id: number }[])[0]!.id;
    const t1 = ((await ds.query(
      `INSERT INTO "password_reset" ("userId", "tokenHash", "expiresAt", "deliveryAttempts") VALUES ($1, $2, $3, 1) RETURNING "id"`,
      [uid, hashToken('purge-token-eeeeeeeeeeeeeeeeeeeeeeeeeeeeee'), Date.now() + 30 * 60_000],
    )) as { id: number }[])[0]!.id;
    await ds.query(
      `INSERT INTO "password_reset_request" ("email", "expiresAt", "nextAttemptAt", "activeTokenId", "sendState", "attempts")
       VALUES ('purge-breaker@test.local', $1, 1, $2, 'prepared', 1)`,
      [Date.now() - 1_000, t1],
    );
    failures = 3; // breaker open
    try {
      const res = await drain();
      expect(res).toEqual({ sent: 0, processed: 0 });
      // Nothing was delivered, but retention still ran: expired row purged, linked token retired.
      expect(((await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset_request" WHERE "email" = 'purge-breaker@test.local'`)) as { n: number }[])[0]!.n).toBe(0);
      const t1row = (await ds.query(`SELECT "usedAt" FROM "password_reset" WHERE "id" = $1`, [t1])) as { usedAt: number | null }[];
      expect(t1row[0]!.usedAt).not.toBeNull();
    } finally {
      failures = 0;
    }
  }, 60000);

  it('מירוץ TTL: עובד שמחליף קישורית בזמן שהניקוי ממתין - הטוקן הנוכחי מכובד, אין יתום', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('purge-race@test.local', $1)`, [hashPassword('whatever1')]);
    const uid = ((await ds.query(`SELECT "id" FROM "app_user" WHERE "email" = 'purge-race@test.local'`)) as { id: number }[])[0]!.id;
    const mk = async (raw: string, reqId: number | null) =>
      ((await ds.query(`INSERT INTO "password_reset" ("userId", "tokenHash", "expiresAt", "deliveryAttempts", "requestId") VALUES ($1, $2, $3, 1, $4) RETURNING "id"`, [
        uid,
        hashToken(raw),
        Date.now() + 30 * 60_000,
        reqId,
      ])) as { id: number }[])[0]!.id;
    const t1 = await mk('purge-race-1-ffffffffffffffffffffffffffffff', null);
    await ds.query(
      `INSERT INTO "password_reset_request" ("email", "expiresAt", "nextAttemptAt", "claimedAt", "claimId", "activeTokenId", "sendState", "attempts")
       VALUES ('purge-race@test.local', $1, 1, $2, 'w', $3, 'prepared', 1) RETURNING "id"`,
      [Date.now() - 1_000, Date.now(), t1],
    );
    const reqId = ((await ds.query(`SELECT "id" FROM "password_reset_request" WHERE "email" = 'purge-race@test.local'`)) as { id: number }[])[0]!.id;
    // A worker mid-phase-1: it holds the queue row lock (guarded renew) and will REPLACE the
    // linkage while the purge's DELETE waits on that same row lock.
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query('BEGIN');
    await c.query(`UPDATE "${schema}"."password_reset_request" SET "claimedAt" = $1 WHERE "id" = $2`, [Date.now(), reqId]);
    // The purge (via a drain; the expired row is never claimed for delivery) now blocks on the
    // worker's row lock.
    const drainP = service.drainResetDeliveries();
    await sleep(400);
    // The worker retires the old attempt, mints and links its replacement, then commits.
    await c.query(`UPDATE "${schema}"."password_reset" SET "usedAt" = $1 WHERE "id" = $2 AND "usedAt" IS NULL`, [Date.now(), t1]);
    const t2 = ((await c.query(
      `INSERT INTO "${schema}"."password_reset" ("userId", "tokenHash", "expiresAt", "deliveryAttempts", "requestId") VALUES ($1, $2, $3, 2, $4) RETURNING "id"`,
      [uid, hashToken('purge-race-2-ffffffffffffffffffffffffffffff'), Date.now() + 30 * 60_000, reqId],
    )) as { rows: { id: number }[] }).rows[0]!.id;
    await c.query(`UPDATE "${schema}"."password_reset_request" SET "activeTokenId" = $1 WHERE "id" = $2`, [t2, reqId]);
    await c.query('COMMIT');
    await c.end();
    await drainP;
    // The purge deleted the expired row AFTER the linkage swap and retired the CURRENT token:
    // T1 and T2 are both dead, nothing live is left behind, nothing was emailed.
    expect(((await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset_request" WHERE "email" = 'purge-race@test.local'`)) as { n: number }[])[0]!.n).toBe(0);
    const states = (await ds.query(`SELECT "id", "usedAt" FROM "password_reset" WHERE "userId" = $1 ORDER BY "id"`, [uid])) as { id: number; usedAt: number | null }[];
    expect(states.length).toBe(2);
    for (const s of states) expect(s.usedAt).not.toBeNull();
  }, 60000);

  it('מועד קטיעה מצטבר: הטיימר מחודש לפני כל פעולה - פעולה איטית נעצרת ביתרה, לא בברירת המחדל', async () => {
    const svc = service as unknown as {
      txBounded: (deadline: number, work: (m: { query: (sql: string, params?: unknown[]) => Promise<unknown> }) => Promise<unknown>) => Promise<unknown>;
    };
    // Budget 600ms. The first 300ms sleep fits; the wrapper re-arms the timeout to the
    // REMAINING ~300ms before the second statement, so pg_sleep(5) is killed at ~300ms (57014)
    // instead of running its full 5s or a fresh 10s session default.
    const t0 = Date.now();
    const killed = await svc.txBounded(Date.now() + 600, async (m) => {
      await m.query('SELECT pg_sleep(0.3)');
      await m.query('SELECT pg_sleep(5)');
      return 'done';
    });
    expect(killed).toBe('expired');
    expect(Date.now() - t0).toBeLessThan(2000);
    // And when the remaining budget falls below the per-phase floor mid-phase, the next
    // statement is never issued at all.
    const refused = await svc.txBounded(Date.now() + 400, async (m) => {
      await m.query('SELECT pg_sleep(0.3)');
      await m.query('SELECT 1');
      return 'done';
    });
    expect(refused).toBe('expired');
  }, 30000);

  it('בריכת החיבורים מוצת: הקליטה נכשלת בתוך הגבול, השורה שורדת ומועברת כשהבריכה מתפנה', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('pool-starve@test.local', $1)`, [hashPassword('whatever1')]);
    expect((await post('/api/auth/forgot-password', { email: 'pool-starve@test.local' })).status).toBe(204);
    // Hold every pooled connection (max 10) busy: acquisition must fail inside the static 5s
    // pool bound, not hang the invocation.
    const runners = await Promise.all(Array.from({ length: 10 }, () => ds.createQueryRunner().connect()));
    const holders = runners.map((r) => r.query('SELECT pg_sleep(6)').catch(() => undefined).finally(() => r.release()));
    const t0 = Date.now();
    const starved = await service.drainResetDeliveries();
    expect(starved).toEqual({ sent: 0, processed: 0 });
    expect(Date.now() - t0).toBeLessThan(9_000);
    // Nothing was lost: once the pool frees, the same row is claimed and delivered.
    await Promise.all(holders);
    const recovered = await service.drainResetDeliveries();
    expect(recovered.sent).toBe(1);
    expect(sent.some((m) => m.to === 'pool-starve@test.local')).toBe(true);
  }, 60000);

  it('ניקוי שקרס אחרי הטומבסטון: הריצה הבאה מכבה את הטוקן היתום ומוחקת את השורה', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('tombstone@test.local', $1)`, [hashPassword('whatever1')]);
    const uid = ((await ds.query(`SELECT "id" FROM "app_user" WHERE "email" = 'tombstone@test.local'`)) as { id: number }[])[0]!.id;
    const tid = ((await ds.query(
      `INSERT INTO "password_reset" ("userId", "tokenHash", "expiresAt", "deliveryAttempts") VALUES ($1, $2, $3, 1) RETURNING "id"`,
      [uid, hashToken('tombstone-ffffffffffffffffffffffffffffffff'), Date.now() + 30 * 60_000],
    )) as { id: number }[])[0]!.id;
    // A previous purge crashed AFTER committing the tombstone but BEFORE retiring the token:
    // the row is durably 'purged' with its linkage recorded, the token still live.
    await ds.query(
      `INSERT INTO "password_reset_request" ("email", "expiresAt", "nextAttemptAt", "claimedAt", "claimId", "activeTokenId", "sendState", "attempts")
       VALUES ('tombstone@test.local', $1, 1, NULL, NULL, $2, 'purged', 1)`,
      [Date.now() - 1_000, tid],
    );
    expect(((await ds.query(`SELECT "usedAt" FROM "password_reset" WHERE "id" = $1`, [tid])) as { usedAt: number | null }[])[0]!.usedAt).toBeNull();
    await service.drainResetDeliveries();
    // The next drain retires the stranded token and consumes the tombstoned row; nothing is sent.
    expect(((await ds.query(`SELECT "usedAt" FROM "password_reset" WHERE "id" = $1`, [tid])) as { usedAt: number | null }[])[0]!.usedAt).not.toBeNull();
    expect(((await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset_request" WHERE "email" = 'tombstone@test.local'`)) as { n: number }[])[0]!.n).toBe(0);
    expect(sent.some((m) => m.to === 'tombstone@test.local')).toBe(false);
  }, 60000);

  it('שורת accepted שפגה: מכובדת בנפרד, הטוקן שנשלח נשאר חי, אין מחיקה עוקפת-טומבסטון', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('accepted-expiry@test.local', $1)`, [hashPassword('whatever1')]);
    const uid = ((await ds.query(`SELECT "id" FROM "app_user" WHERE "email" = 'accepted-expiry@test.local'`)) as { id: number }[])[0]!.id;
    const tid = ((await ds.query(
      `INSERT INTO "password_reset" ("userId", "tokenHash", "expiresAt", "deliveryAttempts") VALUES ($1, $2, $3, 1) RETURNING "id"`,
      [uid, hashToken('accepted-expiry-ffffffffffffffffffffffffffff'), Date.now() + 30 * 60_000],
    )) as { id: number }[])[0]!.id;
    // Provider acceptance committed durably, then the request row EXPIRED before bookkeeping
    // ran (the crash/interrupt window). The emailed link must keep working.
    await ds.query(
      `INSERT INTO "password_reset_request" ("email", "expiresAt", "nextAttemptAt", "claimedAt", "claimId", "activeTokenId", "sendState", "attempts")
       VALUES ('accepted-expiry@test.local', $1, 1, $2, 'w', $3, 'accepted', 1)`,
      [Date.now() - 1_000, Date.now() - 200_000, tid],
    );
    await service.drainResetDeliveries();
    // Retention consumed the row WITHOUT tombstoning it and WITHOUT retiring the emailed token;
    // sentAt was stamped; no duplicate email went out.
    const tok = ((await ds.query(`SELECT "usedAt", "sentAt" FROM "password_reset" WHERE "id" = $1`, [tid])) as { usedAt: number | null; sentAt: number | null }[])[0]!;
    expect(tok.usedAt).toBeNull();
    expect(tok.sentAt).not.toBeNull();
    expect(((await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset_request" WHERE "email" = 'accepted-expiry@test.local'`)) as { n: number }[])[0]!.n).toBe(0);
    expect(sent.some((m) => m.to === 'accepted-expiry@test.local')).toBe(false);
    // And the link still redeems: the user can complete the reset with the emailed token.
    const redeem = await post('/api/auth/reset-password', { token: 'accepted-expiry-ffffffffffffffffffffffffffff', newPassword: 'newpass99' });
    expect(redeem.status).toBe(204);
  }, 60000);

  it('מחסום: קבלת-ספק לא-מחויבת חוסמת טומבסטון; אחרי השחרור השורה אינה מסומנת ואינה מכובה', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('accept-race@test.local', $1)`, [hashPassword('whatever1')]);
    const uid = ((await ds.query(`SELECT "id" FROM "app_user" WHERE "email" = 'accept-race@test.local'`)) as { id: number }[])[0]!.id;
    const tid = ((await ds.query(
      `INSERT INTO "password_reset" ("userId", "tokenHash", "expiresAt", "deliveryAttempts") VALUES ($1, $2, $3, 1) RETURNING "id"`,
      [uid, hashToken('accept-race-ffffffffffffffffffffffffffffff'), Date.now() + 30 * 60_000],
    )) as { id: number }[])[0]!.id;
    await ds.query(
      `INSERT INTO "password_reset_request" ("email", "expiresAt", "nextAttemptAt", "claimedAt", "claimId", "activeTokenId", "sendState", "attempts")
       VALUES ('accept-race@test.local', $1, 1, $2, 'w', $3, 'prepared', 1)`,
      [Date.now() - 1_000, Date.now(), tid],
    );
    const reqId = ((await ds.query(`SELECT "id" FROM "password_reset_request" WHERE "email" = 'accept-race@test.local'`)) as { id: number }[])[0]!.id;
    // The worker's acceptance UPDATE (prepared -> accepted) is UNCOMMITTED and holds the row
    // lock when the purge's tombstone statement starts: the purge's subquery sees the stale
    // 'prepared' snapshot and its UPDATE blocks.
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query('BEGIN');
    await c.query(`UPDATE "${schema}"."password_reset_request" SET "sendState" = 'accepted' WHERE "id" = $1`, [reqId]);
    const drainP = service.drainResetDeliveries();
    await sleep(400);
    await c.query('COMMIT');
    await c.end();
    await drainP;
    // EvalPlanQual re-evaluated the outer predicate on the post-wait version: the accepted row
    // was NOT overwritten to 'purged' and its emailed token was NOT retired.
    const row = ((await ds.query(`SELECT "sendState" FROM "password_reset_request" WHERE "id" = $1`, [reqId])) as { sendState: string | null }[])[0];
    expect(row?.sendState ?? 'accepted').toBe('accepted');
    expect(((await ds.query(`SELECT "usedAt" FROM "password_reset" WHERE "id" = $1`, [tid])) as { usedAt: number | null }[])[0]!.usedAt).toBeNull();
    // The next drain consumes the expired accepted row properly (sentAt stamped, token live).
    await service.drainResetDeliveries();
    expect(((await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset_request" WHERE "id" = $1`, [reqId])) as { n: number }[])[0]!.n).toBe(0);
    expect(((await ds.query(`SELECT "usedAt" FROM "password_reset" WHERE "id" = $1`, [tid])) as { usedAt: number | null }[])[0]!.usedAt).toBeNull();
    expect(sent.some((m) => m.to === 'accept-race@test.local')).toBe(false);
  }, 60000);

  it('הגבלת קצב היא לכל לקוח בנפרד דרך ה-IP המאומת שהאפליקציה מעבירה', async () => {
    const limited = '10.7.7.7';
    const postFrom = (clientIp: string) =>
      fetch(`${base}/api/auth/forgot-password`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-internal-key': KEY, 'x-client-ip': clientIp }, body: JSON.stringify({ email: 'nobody@test.local' }) });
    for (let i = 0; i < 5; i++) expect((await postFrom(limited)).status).toBe(204);
    expect((await postFrom(limited)).status).toBe(429);
    // A different client is unaffected: limiter buckets are per client, not global.
    expect((await postFrom('10.7.7.8')).status).toBe(204);
  }, 30000);

  it('APP_BASE_URL פגום: 503 זהה לכל אימייל, בלי קישור מורעל', async () => {
    const good = process.env['APP_BASE_URL'];
    try {
      for (const bad of ['http://evil.com', 'https://user:pass@app.test', 'https://app.test/x?a=b', 'not-a-url', 'ftp://app.test']) {
        process.env['APP_BASE_URL'] = bad;
        expect((await post('/api/auth/forgot-password', { email: 'lost@test.local' })).status).toBe(503);
        expect((await post('/api/auth/forgot-password', { email: 'ghost@test.local' })).status).toBe(503);
      }
    } finally {
      process.env['APP_BASE_URL'] = good;
    }
  }, 60000);

  it('שירות מייל לא מוגדר: 503 זהה לאימייל רשום ולא רשום', async () => {
    const mod = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot(buildSecurityDataSourceOptions({ ...process.env, DB_SCHEMA: schema })),
        TypeOrmModule.forFeature(ALL_SECURITY_ENTITIES),
      ],
      controllers: [SecurityAuthController, InternalController],
      providers: [SecurityService],
    }).compile();
    const app3 = mod.createNestApplication();
    app3.setGlobalPrefix('api');
    await app3.init();
    await app3.listen(0);
    const base3 = await app3.getUrl();
    const post3 = (email: string) =>
      fetch(`${base3}/api/auth/forgot-password`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-internal-key': KEY, 'x-client-ip': ip() }, body: JSON.stringify({ email }) });
    expect((await post3('lost@test.local')).status).toBe(503);
    expect((await post3('ghost@test.local')).status).toBe(503);
    await app3.close();
  }, 60000);
});
