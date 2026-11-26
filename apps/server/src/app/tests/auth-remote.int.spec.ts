import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from 'pg';
import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from '../database/data-source';
import { ALL_ENTITIES } from '../entities/entities';
import { AuthController } from '../Auth/Control/Auth.controll';
import { AuthDal } from '../Auth/Dal/Auth.dal';
import { AuthMiddleware } from '../Auth/Helpers/Auth.middleware';
import { resetAuthModeCache, signSession } from '../Auth/Helpers/Auth.helpers';
import { createHash } from 'crypto';
import { AuthService } from '../Auth/Service/Auth.servise';
import { SeasonController } from '../Season/Control/Season.controll';
import { SeasonDal } from '../Season/Dal/Season.dal';
import { SeasonService } from '../Season/Service/Season.servise';
/* eslint-disable @nx/enforce-module-boundaries -- this end-to-end spec intentionally boots the real security app beside the server */
import { buildSecurityDataSourceOptions } from '@seasonal-manager/security/app/database/data-source';
import { ALL_SECURITY_ENTITIES } from '@seasonal-manager/security/app/entities/entities';
import { SecurityAuthController } from '@seasonal-manager/security/app/auth.controller';
import { InternalController } from '@seasonal-manager/security/app/internal.controller';
import { SecurityService } from '@seasonal-manager/security/app/security.service';
import { hashPassword } from '@seasonal-manager/security/app/auth.helpers';
/* eslint-enable @nx/enforce-module-boundaries */

const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;

d('אימות מרוחק מול שרת אבטחה אמיתי ו-PostgreSQL', () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  const appSchema = `apptest_${suffix}`;
  const secSchema = `sectest_${suffix}`;
  const KEY = 'test-internal-key-test-internal-key';
  let app: INestApplication;
  let security: INestApplication;
  let base: string;
  let secDs: DataSource;

  const authed = (path: string, cookie?: string, init: RequestInit = {}) =>
    fetch(`${base}${path}`, { ...init, headers: { ...(init.headers as Record<string, string>), ...(cookie ? { cookie } : {}) } });

  beforeAll(async () => {
    process.env['AUTH_SECRET'] = 'test-secret-test-secret-test-secret-12';
    process.env['INTERNAL_KEY'] = KEY;
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`CREATE SCHEMA "${appSchema}"`);
    await c.query(`CREATE SCHEMA "${secSchema}"`);
    await c.end();

    // Security service (its own schema = its own database boundary in the test).
    const secMod = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot(buildSecurityDataSourceOptions({ ...process.env, DB_SCHEMA: secSchema })),
        TypeOrmModule.forFeature(ALL_SECURITY_ENTITIES),
      ],
      controllers: [SecurityAuthController, InternalController],
      providers: [SecurityService],
    }).compile();
    security = secMod.createNestApplication();
    security.setGlobalPrefix('api');
    await security.init();
    await security.listen(0);
    const secBase = await security.getUrl();

    // The migrated user exists in BOTH databases with the same id (migration preserves ids).
    // The app-side id 1 was seeded by the app's own migrations (demo@seasonal.local); mirror that in the security DB.
    secDs = secMod.get(DataSource);
    await secDs.query(`INSERT INTO "app_user" ("id", "email", "passwordHash") VALUES (1, 'demo@seasonal.local', '!')`);
    await secDs.query(`SELECT setval('"app_user_id_seq"', 1, true)`);
    // Signup is admin-only: seed an admin (for user creation) and an independent non-admin
    // (for the login/logout flows), each with a real hash - the tests stay decoupled from each other.
    await secDs.query(`INSERT INTO "app_user" ("email", "passwordHash", "role") VALUES ('admin@test.local', $1, 'admin')`, [hashPassword('adminpass1')]);
    await secDs.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('newuser@test.local', $1)`, [hashPassword('password-1')]);

    process.env['SECURITY_API_URL'] = secBase;
    process.env['SECURITY_INTERNAL_KEY'] = KEY;

    const appMod = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot(buildDataSourceOptions({ ...process.env, DB_SCHEMA: appSchema })),
        TypeOrmModule.forFeature(ALL_ENTITIES),
      ],
      controllers: [AuthController, SeasonController],
      providers: [AuthService, AuthDal, SeasonService, SeasonDal],
    }).compile();
    const appDs = appMod.get(DataSource);
    // Remote mode is a DB flag: every instance converges on it, no env propagation needed.
    await appDs.query(`INSERT INTO "auth_control" ("key", "value") VALUES ('mode', 'remote')`);
    app = appMod.createNestApplication();
    const middleware = new AuthMiddleware(appDs);
    app.use((req: never, res: never, next: never) => middleware.use(req, res, next));
    await app.init();
    await app.listen(0);
    base = await app.getUrl();
  }, 90000);

  afterAll(async () => {
    await app?.close();
    await security?.close();
    delete process.env['SECURITY_API_URL'];
    delete process.env['SECURITY_INTERNAL_KEY'];
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`DROP SCHEMA IF EXISTS "${appSchema}" CASCADE`);
    await c.query(`DROP SCHEMA IF EXISTS "${secSchema}" CASCADE`);
    await c.end();
  });

  it('סשן HMAC ישן מומר שקוף לסשן מרוחק בלי התחברות מחדש', async () => {
    const legacyCookie = `sid=${signSession(1)}`;
    const res = await authed('/seasons', legacyCookie);
    expect(res.status).toBe(200);
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('sid=');
    const newCookie = setCookie.split(';')[0]!;
    expect(newCookie).not.toBe(legacyCookie);
    // The exchanged token is now a real remote session.
    expect((await authed('/seasons', newCookie)).status).toBe(200);
  });

  it('טוקן מזויף נדחה, ובלי טוקן נדרש login', async () => {
    expect((await authed('/seasons', 'sid=forged.token')).status).toBe(401);
    expect((await authed('/seasons')).status).toBe(401);
  });

  it('הרשמה דרך ה-proxy: אנונימי 401, לא-מנהל 403, מנהל יוצר משתמש במסד האבטחה עם שורת רישום מקומית', async () => {
    // Unauthenticated: the middleware answers before the request reaches the controller.
    const anon = await authed('/auth/signup', undefined, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'Anon@Test.local', password: 'password-1' }),
    });
    expect(anon.status).toBe(401);

    // Authenticated but not an admin: 403, distinct from the unauthenticated 401.
    const userLogin = await authed('/auth/login', undefined, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'newuser@test.local', password: 'password-1' }),
    });
    expect(userLogin.status).toBe(200);
    const userCookie = (userLogin.headers.get('set-cookie') ?? '').split(';')[0]!;
    const forbidden = await authed('/auth/signup', userCookie, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'Nope@Test.local', password: 'password-1' }),
    });
    expect(forbidden.status).toBe(403);

    // Admin creates the user through the proxy: 201 with the new user only, no session cookie -
    // the admin stays signed in as themselves, the new user signs in with the temporary password.
    const adminLogin = await authed('/auth/login', undefined, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'admin@test.local', password: 'adminpass1' }),
    });
    expect(adminLogin.status).toBe(200);
    const adminCookie = (adminLogin.headers.get('set-cookie') ?? '').split(';')[0]!;
    const res = await authed('/auth/signup', adminCookie, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'Created@Test.local', password: 'password-1' }),
    });
    expect(res.status).toBe(201);
    expect(res.headers.get('set-cookie')).toBeNull();
    const user = (await res.json()) as { id: number; email: string; role: string; mustChangePassword: boolean };
    expect(user).toMatchObject({ email: 'created@test.local', role: 'user', mustChangePassword: true });

    // First login forces the password replacement before any other path is reachable.
    const createdLogin = await authed('/auth/login', undefined, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'created@test.local', password: 'password-1' }),
    });
    expect(createdLogin.status).toBe(200);
    const cookie = (createdLogin.headers.get('set-cookie') ?? '').split(';')[0]!;
    expect((await authed('/seasons', cookie)).status).toBe(403);
    const change = await authed('/auth/change-password', cookie, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ currentPassword: 'password-1', newPassword: 'createdpass1' }),
    });
    expect(change.status).toBe(204);
    expect((await authed('/seasons', cookie)).status).toBe(200);

    // Local registry row exists with the same identity (placeholder hash, never a credential).
    const rows = (await app.get(DataSource).query(`SELECT "email", "passwordHash" FROM "app_user" WHERE "id" = $1`, [user.id])) as { email: string; passwordHash: string }[];
    expect(rows.length).toBe(1);
    expect(rows[0]!.email).toBe('created@test.local');
    expect(rows[0]!.passwordHash).toBe('!');
  });

  it('התנתקות מנתקת מיד מרחוק - הטוקן מת אפילו עם העוגייה', async () => {
    const login = await authed('/auth/login', undefined, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'newuser@test.local', password: 'password-1' }),
    });
    const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0]!;
    expect((await authed('/seasons', cookie)).status).toBe(200);
    expect((await authed('/auth/logout', cookie, { method: 'POST' })).status).toBe(204);
    expect((await authed('/seasons', cookie)).status).toBe(401);
  });

  it('אי אפשר לעקוף התנתקות: שידור חוזר של הטוקן המקורי מדור ישן נדחה', async () => {
    // Distinct token from the first test's (signSession is second-resolution): shift now.
    const legacyCookie = `sid=${signSession(1, Date.now() + 60_000)}`;
    const first = await authed('/seasons', legacyCookie);
    expect(first.status).toBe(200);
    const newCookie = (first.headers.get('set-cookie') ?? '').split(';')[0]!;
    // Logout revokes the exchanged remote session...
    expect((await authed('/auth/logout', newCookie, { method: 'POST' })).status).toBe(204);
    expect((await authed('/seasons', newCookie)).status).toBe(401);
    // ...and replaying the ORIGINAL legacy token cannot mint a fresh one: it was already exchanged.
    expect((await authed('/seasons', legacyCookie)).status).toBe(401);
  });

  it('בקשות מקבילות עם אותה עוגייה ישנה מצליחות כולן - רק אחת ממירה, השאר מנצלות', async () => {
    const legacyCookie = `sid=${signSession(1, Date.now() + 120_000)}`;
    const results = await Promise.all(Array.from({ length: 5 }, () => authed('/seasons', legacyCookie)));
    expect(results.every((r) => r.status === 200)).toBe(true);
    const minted = results.map((r) => r.headers.get('set-cookie') ?? '').filter((c) => c.includes('sid='));
    expect(minted.length).toBe(1); // exactly one racing request minted the remote session
    expect((await authed('/seasons', minted[0]!.split(';')[0]!)).status).toBe(200);
  });

  it('חלון החיתוך: freeze מקומי עוצר קבלת טוקנים ישנים גם כשמטמון המצב עוד לא התעדכן', async () => {
    const appDs = app.get(DataSource);
    await appDs.query(`INSERT INTO "auth_control" ("key", "value") VALUES ('freeze', 'true') ON CONFLICT ("key") DO UPDATE SET "value" = 'true'`);
    await appDs.query(`UPDATE "auth_control" SET "value" = 'local' WHERE "key" = 'mode'`);
    resetAuthModeCache(); // simulate a warm instance whose cache still says 'local'
    const legacyCookie = `sid=${signSession(1, Date.now() + 180_000)}`;
    expect((await authed('/seasons', legacyCookie)).status).toBe(503);
    await appDs.query(`UPDATE "auth_control" SET "value" = 'remote' WHERE "key" = 'mode'`);
    await appDs.query(`UPDATE "auth_control" SET "value" = 'false' WHERE "key" = 'freeze'`);
    resetAuthModeCache();
  });

  it('טוקנים פגי תוקף נדחים - גם legacy ישן וגם opaque', async () => {
    const expiredLegacy = `sid=${signSession(1, Date.now() - 16 * 24 * 3600 * 1000)}`;
    expect((await authed('/seasons', expiredLegacy)).status).toBe(401);
    const opaque = 'expired-opaque-test-token';
    await secDs.query(`INSERT INTO "auth_session" ("tokenHash", "userId", "expiresAt") VALUES ($1, 1, $2)`, [
      createHash('sha256').update(opaque).digest('hex'),
      Date.now() - 1000,
    ]);
    expect((await authed('/seasons', `sid=${opaque}`)).status).toBe(401);
  });

  it('סטטוס שליחת מייל השחזור: מנהל בלבד, בלי נתוני משתמשים', async () => {
    const loginAs = async (email: string, password: string) =>
      ((await authed('/auth/login', undefined, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) })).headers.get('set-cookie') ?? '').split(';')[0]!;
    expect((await authed('/auth/mail-status')).status).toBe(401);
    const user = await loginAs('newuser@test.local', 'password-1');
    expect((await authed('/auth/mail-status', user)).status).toBe(403);
    const admin = await loginAs('admin@test.local', 'adminpass1');
    const res = await authed('/auth/mail-status', admin);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(['configured', 'lastOkAt', 'pausedUntil', 'since', 'state']);
    expect(body.configured).toBe(false); // this test security app has no mail provider wired
    // a persisted token_dead record is reported only while a provider is configured; here it must not leak a stale alarm
    expect(body.state).toBe('not_configured');
  });


  it('שרת אבטחה לא זמין = 503 fail-closed, לא כניסה ולא אנונימי', async () => {
    const login = await authed('/auth/login', undefined, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'newuser@test.local', password: 'password-1' }),
    });
    const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0]!;
    await security.close();
    expect((await authed('/seasons', cookie)).status).toBe(503);
    // Logout while the security service is down must NOT silently clear the cookie: the remote
    // session was not revoked, so the client hears the failure and the cookie stays.
    const out = await authed('/auth/logout', cookie, { method: 'POST' });
    expect(out.status).toBe(503);
    expect(out.headers.get('set-cookie') ?? '').not.toContain('Max-Age=0');
  });
});
