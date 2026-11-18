import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from 'pg';
import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from '../database/data-source';
import { AuthController } from '../Auth/Control/Auth.controll';
import { AuthDal } from '../Auth/Dal/Auth.dal';
import { AuthMiddleware } from '../Auth/Helpers/Auth.middleware';
import { hashPassword, resetAuthModeCache, signSession } from '../Auth/Helpers/Auth.helpers';
import { AuthService } from '../Auth/Service/Auth.servise';
import { ALL_ENTITIES, UserEntity } from '../entities/entities';

const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;

/** Admin-only user creation and the forced/voluntary password lifecycle, against real PostgreSQL (local mode). */
d('ניהול משתמשים וסיסמאות מול PostgreSQL', () => {
  const schema = `test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  let app: INestApplication;
  let base: string;
  let adminId: number;
  let userId: number;

  const realFetch = globalThis.fetch;
  const asUser = (uid: number) => ((u: RequestInfo | URL, init?: RequestInit) =>
    realFetch(u, { ...init, headers: { cookie: `sid=${signSession(uid)}`, ...(init?.headers as Record<string, string>) } })) as typeof fetch;

  beforeAll(async () => {
    process.env['AUTH_SECRET'] = 'test-secret-test-secret-test-secret-12';
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`CREATE SCHEMA "${schema}"`);
    await c.end();
    const mod = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot(buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema })),
        TypeOrmModule.forFeature(ALL_ENTITIES),
      ],
      controllers: [AuthController],
      providers: [AuthService, AuthDal],
    }).compile();
    app = mod.createNestApplication();
    const guard = new AuthMiddleware(mod.get(DataSource));
    app.use((req: never, res: never, next: never) => guard.use(req, res, next));
    await app.init();
    const ds = mod.get(DataSource);
    const users = ds.getRepository(UserEntity);
    adminId = (await users.save(users.create({ email: 'admin@test.local', passwordHash: hashPassword('adminpass1'), role: 'admin' }))).id;
    userId = (await users.save(users.create({ email: 'user@test.local', passwordHash: hashPassword('userpass12') }))).id;
    await app.listen(0);
    base = await app.getUrl();
  }, 60000);

  afterAll(async () => {
    globalThis.fetch = realFetch;
    await app?.get(DataSource).destroy();
    await app?.close();
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`DROP SCHEMA "${schema}" CASCADE`);
    await c.end();
  });

  const post = (path: string, body: unknown) =>
    fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  it('הרשמה ללא התחברות נדחית 401', async () => {
    globalThis.fetch = realFetch;
    const res = await post('/auth/signup', { email: 'x@test.local', password: 'password1' });
    expect(res.status).toBe(401);
  });

  it('משתמש שאינו מנהל נדחה 403', async () => {
    globalThis.fetch = asUser(userId);
    const res = await post('/auth/signup', { email: 'x@test.local', password: 'password1' });
    expect(res.status).toBe(403);
  });

  it('מנהל יוצר משתמש עם mustChangePassword, בלי להחליף את הסשן של עצמו, ו-role בגוף מתעלמים', async () => {
    globalThis.fetch = asUser(adminId);
    const res = await post('/auth/signup', { email: 'New@Test.local', password: 'temppass1', role: 'admin' });
    expect(res.status).toBe(201);
    expect(res.headers.get('set-cookie')).toBeNull();
    const body = (await res.json()) as { id: number; email: string; role: string; mustChangePassword: boolean };
    expect(body).toMatchObject({ email: 'new@test.local', role: 'user', mustChangePassword: true });
  });

  it('משתמש חדש: כניסה עם הסיסמה הזמנית, כל נתיב אחר חסום 403 עד להחלפה', async () => {
    globalThis.fetch = realFetch;
    const login = await post('/auth/login', { email: 'new@test.local', password: 'temppass1' });
    expect(login.status).toBe(200);
    const me = (await login.json()) as { id: number; mustChangePassword: boolean };
    expect(me.mustChangePassword).toBe(true);

    globalThis.fetch = asUser(me.id);
    const blocked = await post('/auth/signup', { email: 'y@test.local', password: 'password1' });
    expect(blocked.status).toBe(403);
    const meRes = await fetch(`${base}/auth/me`);
    expect(meRes.status).toBe(200);
  });

  it('החלפת סיסמה: סיסמה נוכחית שגויה 401, נכונה מנקה את הדגל ומאפשרת כניסה עם החדשה', async () => {
    globalThis.fetch = realFetch;
    const login = await post('/auth/login', { email: 'user@test.local', password: 'userpass12' });
    const me = (await login.json()) as { id: number };
    globalThis.fetch = asUser(me.id);

    const wrong = await post('/auth/change-password', { currentPassword: 'nope-nope', newPassword: 'betterpass1' });
    expect(wrong.status).toBe(401);

    const ok = await post('/auth/change-password', { currentPassword: 'userpass12', newPassword: 'betterpass1' });
    expect(ok.status).toBe(204);

    globalThis.fetch = realFetch;
    const oldLogin = await post('/auth/login', { email: 'user@test.local', password: 'userpass12' });
    expect(oldLogin.status).toBe(401);
    const newLogin = await post('/auth/login', { email: 'user@test.local', password: 'betterpass1' });
    expect(newLogin.status).toBe(200);
    expect(((await newLogin.json()) as { mustChangePassword: boolean }).mustChangePassword).toBe(false);
  });

  it('סשן מת ב-remote: הכניסה נשארת פתוחה, נתיב סגור מנקה את העוגייה המתה', async () => {
    const ds = app.get(DataSource);
    const prevUrl = process.env['SECURITY_API_URL'];
    const prevKey = process.env['SECURITY_INTERNAL_KEY'];
    const fakeSecurity = (u: RequestInfo | URL, init?: RequestInit) => {
      const path = String(u);
      if (path.includes('/api/internal/introspect')) return Promise.resolve(new Response('{}', { status: 401 }));
      if (path.includes('/api/auth/login')) {
        return Promise.resolve(
          new Response(JSON.stringify({ user: { id: userId, email: 'user@test.local', role: 'user', mustChangePassword: false }, token: 'opaque-session-token' }), { status: 200, headers: { 'content-type': 'application/json' } }),
        );
      }
      return realFetch(u, init);
    };
    const dead = { cookie: 'sid=dead-token-value' };
    try {
      await ds.query(`INSERT INTO "auth_control" ("key", "value") VALUES ('mode', 'remote') ON CONFLICT ("key") DO UPDATE SET "value" = 'remote'`);
      process.env['SECURITY_API_URL'] = 'https://security.test';
      process.env['SECURITY_INTERNAL_KEY'] = 'test-key';
      resetAuthModeCache();
      globalThis.fetch = fakeSecurity as typeof fetch;

      // Public path: a dead cookie must not block re-login; the fresh session cookie wins.
      const loginRes = await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', ...dead }, body: JSON.stringify({ email: 'user@test.local', password: 'userpass12' }) });
      expect(loginRes.status).toBe(200);
      const loginCookie = loginRes.headers.get('set-cookie') ?? '';
      expect(loginCookie).toContain('sid=opaque-session-token');
      expect(loginCookie).not.toContain('Max-Age=0');

      // Closed path: still 401, and the response clears the dead cookie so the browser stops presenting it.
      const meRes = await fetch(`${base}/auth/me`, { headers: dead });
      expect(meRes.status).toBe(401);
      expect(meRes.headers.get('set-cookie') ?? '').toContain('Max-Age=0');
    } finally {
      await ds.query(`DELETE FROM "auth_control" WHERE "key" = 'mode'`);
      resetAuthModeCache();
      globalThis.fetch = realFetch;
      if (prevUrl === undefined) delete process.env['SECURITY_API_URL']; else process.env['SECURITY_API_URL'] = prevUrl;
      if (prevKey === undefined) delete process.env['SECURITY_INTERNAL_KEY']; else process.env['SECURITY_INTERNAL_KEY'] = prevKey;
    }
  });
});
