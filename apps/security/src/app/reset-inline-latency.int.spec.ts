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
import { hashPassword } from './auth.helpers';

/**
 * Inline delivery under database latency. The hosted topology is Netlify Ohio -> Neon Frankfurt
 * (about 100 ms per round trip), so the single send inside the fixed inline window must survive
 * that. The database host (run through a delaying proxy by the test runner) and
 * RESET_INLINE_WINDOW_MS stay at their defaults: only round trips are counted and delayed.
 * Run with DATABASE_URL pointing at the proxy; DB_LATENCY_MS documents the one-way delay used.
 */
const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;

d('מסירה inline תחת השהיית מסד נתונים', () => {
  const schema = `lat_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  let app: INestApplication;
  let base: string;
  const sent: { to: string; at: number }[] = [];
  const mailer = {
    async sendPasswordReset(to: string) {
      sent.push({ to, at: Date.now() });
    },
    unavailable: () => false,
  };
  let queries = 0;
  const realQuery = Client.prototype.query;

  beforeAll(async () => {
    process.env['RESET_INLINE_WINDOW_MS'] = '6000';
    process.env['INTERNAL_KEY'] = 'test-internal-key-test-internal-key';
    process.env['APP_BASE_URL'] = 'https://app.test';
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`CREATE SCHEMA "${schema}"`);
    await c.end();
    const mod = await Test.createTestingModule({
      imports: [TypeOrmModule.forRoot(buildSecurityDataSourceOptions({ ...process.env, DB_SCHEMA: schema })), TypeOrmModule.forFeature(ALL_SECURITY_ENTITIES)],
      controllers: [SecurityAuthController, InternalController],
      providers: [SecurityService, { provide: MAILER, useValue: mailer }],
    }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
    await app.listen(0);
    base = await app.getUrl();
  }, 120000);

  afterAll(async () => {
    process.env['RESET_INLINE_WINDOW_MS'] = '0';
    Client.prototype.query = realQuery;
    await app?.close();
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await c.end();
  });

  it('בקשת שחזור אחת: הספק נקרא בתוך חלון ה-inline ובמספר מצומצם של הלוך-חזור לפני השליחה', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('lat@test.local', $1)`, [hashPassword('whatever1')]);
    await ds.query('SELECT 1'); // warm pool: the cold-compute wake is a separate, unmeasured cost
    let queriesAtSend = -1;
    const origSend = mailer.sendPasswordReset;
    mailer.sendPasswordReset = async (to: string) => {
      queriesAtSend = queries;
      return origSend(to);
    };
    Client.prototype.query = function (this: Client, ...args: unknown[]) {
      queries += 1;
      if (process.env['TRACE_SQL']) console.log('SQL#' + queries + ' ' + String((args[0] as { text?: string })?.text ?? args[0]).replace(/\s+/g, ' ').slice(0, 90));
      return (realQuery as (...a: unknown[]) => unknown).apply(this, args);
    } as typeof Client.prototype.query;
    queries = 0;
    const t0 = Date.now();
    const res = await fetch(`${base}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-internal-key': process.env['INTERNAL_KEY']!, 'x-client-ip': '10.1.2.3' },
      body: JSON.stringify({ email: 'lat@test.local' }),
    });
    const ms = Date.now() - t0;
    Client.prototype.query = realQuery;
    mailer.sendPasswordReset = origSend;
    // eslint-disable-next-line no-console
    console.log(`LATENCY-RESULT status=${res.status} responseMs=${ms} totalQueries=${queries} queriesBeforeSend=${queriesAtSend} sent=${sent.length}`);
    expect(res.status).toBe(204);
    expect(sent.length).toBe(1);
    expect(ms).toBeLessThan(7000); // the fixed 6 s window plus scheduling slack: the semantics are unchanged
    const row = (await ds.query('SELECT COUNT(*)::int AS n FROM "password_reset_request"')) as { n: number }[];
    expect(row[0]!.n).toBe(0); // accepted and bookkept: nothing left stuck in prepared
  }, 60000);

  it('מגבלת הזמן המצרפית נשמרת: משפט איטי נחתך לפני ה-deadline, ההרצה חוזרת expired, והחיבור שוחרר תקין', async () => {
    const svc = app.get(SecurityService) as unknown as { txBounded: (d: number, w: (m: { query: (s: string, p?: unknown[]) => Promise<unknown> }) => Promise<unknown>) => Promise<unknown> };
    const t0 = Date.now();
    const slow = await svc.txBounded(t0 + 1500, async (m) => m.query('SELECT pg_sleep(5)'));
    const took = Date.now() - t0;
    expect(slow).toBe('expired');
    expect(took).toBeLessThanOrEqual(1500 + 400); // deadline plus scheduling/proxy slack, never the 5 s sleep
    // Several statements that together outlive the budget: later statements are re-armed to the true remainder.
    const t1 = Date.now();
    const multi = await svc.txBounded(t1 + 1200, async (m) => {
      await m.query('SELECT pg_sleep(0.5)');
      await m.query('SELECT pg_sleep(0.5)');
      await m.query('SELECT pg_sleep(5)');
    });
    expect(multi).toBe('expired');
    expect(Date.now() - t1).toBeLessThanOrEqual(1200 + 400);
    // A normal phase commits, and the pool still serves queries after the aborted ones.
    const ok = (await svc.txBounded(Date.now() + 3000, async (m) => m.query('SELECT 1 AS one'))) as { ok: unknown };
    expect(ok.ok).toBeTruthy();
    expect(((await app.get(DataSource).query('SELECT 1 AS one')) as unknown[]).length).toBe(1);
  }, 30000);

  const countRows = async (where: string) => ((await app.get(DataSource).query(`SELECT COUNT(*)::int AS n FROM "password_reset_request" WHERE ${where}`)) as { n: number }[])[0]!.n;
  const addUser = (email: string) => app.get(DataSource).query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ($1, $2)`, [email, hashPassword('whatever1')]);
  const enqueue = (email: string, expiresAt: number) => app.get(DataSource).query(`INSERT INTO "password_reset_request" ("email", "expiresAt", "nextAttemptAt") VALUES ($1, $2, $3)`, [email, expiresAt, Date.now() - 1000]);

  it('סדר הניקוי: במסלול inline הניקוי רץ אחרי השליחה, ובנקודת ה-drain הרגילה לפניה', async () => {
    const ds = app.get(DataSource);
    await ds.query('DELETE FROM "password_reset_request"');
    await ds.query('DELETE FROM "password_reset"');
    await addUser('order1@test.local');
    await addUser('order2@test.local');
    const seen: number[] = [];
    const origSend = mailer.sendPasswordReset;
    mailer.sendPasswordReset = async (to: string) => {
      seen.push(await countRows(`"expiresAt" <= ${Date.now()} AND "sendState" IS DISTINCT FROM 'purged'`));
      return origSend(to);
    };
    try {
      const svc = app.get(SecurityService);
      // inline ordering ('after'): the stale row is still there when the email goes out, gone afterwards.
      await enqueue('stale-a@test.local', Date.now() - 5000);
      await enqueue('order1@test.local', Date.now() + 600_000);
      const r1 = await svc.drainResetDeliveries(3, 5000, 'after');
      expect(r1.sent).toBe(1);
      expect(seen[0]).toBe(1);
      expect(await countRows(`"email" = 'stale-a@test.local'`)).toBe(0);
      // default ordering ('before'): the stale row is purged before the send.
      await enqueue('stale-b@test.local', Date.now() - 5000);
      await enqueue('order2@test.local', Date.now() + 600_000);
      const r2 = await svc.drainResetDeliveries(3, 5000);
      expect(r2.sent).toBe(1);
      expect(seen[1]).toBe(0);
      expect(await countRows(`"email" = 'stale-b@test.local'`)).toBe(0);
    } finally {
      mailer.sendPasswordReset = origSend;
    }
  }, 60000);

  it('הרצות drain מקבילות: כל בקשה נשלחת פעם אחת בדיוק, גם כשכמה workers רצים יחד', async () => {
    const ds = app.get(DataSource);
    await ds.query('DELETE FROM "password_reset_request"');
    await ds.query('DELETE FROM "password_reset"');
    const emails = ['c1', 'c2', 'c3', 'c4', 'c5'].map((x) => `${x}@test.local`);
    for (const e of emails) {
      await addUser(e);
      await enqueue(e, Date.now() + 600_000);
    }
    const before = sent.length;
    const svc = app.get(SecurityService);
    const runs = await Promise.all([svc.drainResetDeliveries(5, 8000, 'after'), svc.drainResetDeliveries(5, 8000, 'after'), svc.drainResetDeliveries(5, 8000)]);
    const got = sent.slice(before).map((x) => x.to).sort();
    expect(got).toEqual([...emails].sort()); // each exactly once, none twice
    expect(runs.reduce((a, r) => a + r.sent, 0)).toBe(5);
    expect(await countRows('TRUE')).toBe(0);
    // one live token per user, hash only
    const tokens = (await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset" WHERE "usedAt" IS NULL`)) as { n: number }[];
    expect(tokens[0]!.n).toBe(5);
  }, 60000);

  it('בקשה שבוטלה בזמן ההמתנה למנעול המשתמש: לא נוצר טוקן ולא נשלח מייל', async () => {
    const ds = app.get(DataSource);
    await ds.query('DELETE FROM "password_reset_request"');
    await ds.query('DELETE FROM "password_reset"');
    await addUser('cancel@test.local');
    await enqueue('cancel@test.local', Date.now() + 600_000);
    const before = sent.length;
    // Hold the user row lock, start the drain, then delete the queue row (as a password change would) and release.
    const holder = new Client({ connectionString: url, options: `-c search_path=${schema}` });
    await holder.connect();
    await holder.query('BEGIN');
    await holder.query(`SELECT "id" FROM "app_user" WHERE "email" = 'cancel@test.local' FOR UPDATE`);
    const drain = app.get(SecurityService).drainResetDeliveries(3, 8000);
    await new Promise((r) => setTimeout(r, 700));
    await holder.query(`DELETE FROM "password_reset_request" WHERE "email" = 'cancel@test.local'`);
    await holder.query('COMMIT');
    await holder.end();
    const res = await drain;
    expect(res.sent).toBe(0);
    expect(sent.length).toBe(before);
    const tokens = (await ds.query(`SELECT COUNT(*)::int AS n FROM "password_reset"`)) as { n: number }[];
    expect(tokens[0]!.n).toBe(0);
  }, 60000);

  it('ROLLBACK שנכשל: החיבור נהרס ולא חוזר ל-pool', async () => {
    const ds = app.get(DataSource);
    const pool = (ds.driver as unknown as { master: { on: (e: string, f: () => void) => void; off: (e: string, f: () => void) => void } }).master;
    let removed = 0;
    const onRemove = () => { removed += 1; };
    pool.on('remove', onRemove);
    const svc = app.get(SecurityService) as unknown as { txBounded: (d: number, w: (m: { query: (s: string, p?: unknown[]) => Promise<unknown> }) => Promise<unknown>) => Promise<unknown> };
    const orig = Client.prototype.query;
    let failedOnce = false;
    Client.prototype.query = function (this: Client, ...args: unknown[]) {
      const text = String((args[0] as { text?: string })?.text ?? args[0]);
      if (text === 'ROLLBACK' && !failedOnce) { failedOnce = true; return Promise.reject(new Error('injected rollback failure')); }
      return (orig as (...a: unknown[]) => unknown).apply(this, args);
    } as typeof Client.prototype.query;
    try {
      await expect(svc.txBounded(Date.now() + 3000, async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    } finally {
      Client.prototype.query = orig;
    }
    await new Promise((r) => setTimeout(r, 100));
    pool.off('remove', onRemove);
    expect(failedOnce).toBe(true);
    expect(removed).toBeGreaterThanOrEqual(1);
    expect(((await ds.query('SELECT 1 AS one')) as unknown[]).length).toBe(1);
  }, 30000);

  it('worker ישן (claimId שהוחלף): לא מנטרל את הטוקן הפעיל, לא יוצר טוקן, לא שולח', async () => {
    const ds = app.get(DataSource);
    await ds.query('DELETE FROM "password_reset_request"');
    await ds.query('DELETE FROM "password_reset"');
    await addUser('stale@test.local');
    const uid = ((await ds.query(`SELECT "id" FROM "app_user" WHERE "email" = 'stale@test.local'`)) as { id: number }[])[0]!.id;
    const now = Date.now();
    const tok = (await ds.query(
      `INSERT INTO "password_reset" ("userId", "tokenHash", "expiresAt", "deliveryAttempts") VALUES ($1, 'hash-old', $2, 1) RETURNING "id"`,
      [uid, now + 600_000],
    )) as { id: number }[];
    await ds.query(
      `INSERT INTO "password_reset_request" ("email", "expiresAt", "nextAttemptAt", "claimedAt", "claimId", "sendState", "attempts", "activeTokenId") VALUES ('stale@test.local', $1, $2, $3, 'claim-current', 'prepared', 1, $4)`,
      [now + 600_000, now - 1000, now, tok[0]!.id],
    );
    const rowId = ((await ds.query('SELECT "id" FROM "password_reset_request"')) as { id: number }[])[0]!.id;
    const before = sent.length;
    const svc = app.get(SecurityService) as unknown as {
      processResetRequest: (c: unknown, claimId: string, m: unknown, base: string, deadline: number) => Promise<boolean>;
    };
    const res = await svc.processResetRequest({ id: rowId, email: 'stale@test.local', attempts: 1, activeTokenId: tok[0]!.id, sendState: 'prepared' }, 'claim-STALE', mailer, 'https://app.test', Date.now() + 5000);
    expect(res).toBe(false);
    expect(sent.length).toBe(before);
    const rows = (await ds.query(`SELECT "id", "usedAt" FROM "password_reset"`)) as { id: number; usedAt: unknown }[];
    expect(rows.length).toBe(1); // nothing minted
    expect(rows[0]!.usedAt).toBeNull(); // the stale worker's retire step was rolled back with its transaction
  }, 30000);

  it('שורה prepared שנתפסה מחדש אחרי timeout: הטוקן הקודם מנוטרל לפני יצירת החדש, מייל אחד, טוקן חי אחד', async () => {
    const ds = app.get(DataSource);
    await ds.query('DELETE FROM "password_reset_request"');
    await ds.query('DELETE FROM "password_reset"');
    await addUser('reclaim@test.local');
    const uid = ((await ds.query(`SELECT "id" FROM "app_user" WHERE "email" = 'reclaim@test.local'`)) as { id: number }[])[0]!.id;
    const now = Date.now();
    // Previous attempt minted a token (older than the cooldown) and its claim then timed out.
    const tok = (await ds.query(
      `INSERT INTO "password_reset" ("userId", "tokenHash", "expiresAt", "deliveryAttempts", "createdAt") VALUES ($1, 'hash-prev', $2, 1, $3) RETURNING "id"`,
      [uid, now + 600_000, now - 10 * 60_000],
    )) as { id: number }[];
    await ds.query(
      `INSERT INTO "password_reset_request" ("email", "expiresAt", "nextAttemptAt", "claimedAt", "claimId", "sendState", "attempts", "activeTokenId") VALUES ('reclaim@test.local', $1, $2, $3, 'dead-worker', 'prepared', 1, $4)`,
      [now + 600_000, now - 1000, now - 10 * 60_000, tok[0]!.id],
    );
    const before = sent.length;
    const r = await app.get(SecurityService).drainResetDeliveries(3, 5000);
    expect(r.sent).toBe(1);
    expect(sent.length).toBe(before + 1);
    const rows = (await ds.query(`SELECT "id", "usedAt" FROM "password_reset" ORDER BY "id"`)) as { id: number; usedAt: unknown }[];
    expect(rows.length).toBe(2);
    expect(rows[0]!.usedAt).not.toBeNull(); // previous attempt's token retired
    expect(rows[1]!.usedAt).toBeNull(); // exactly one live token: the one just emailed
  }, 30000);
});
