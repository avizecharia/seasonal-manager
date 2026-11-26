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
import { createHash } from 'crypto';
import { hashPassword, hashToken } from './auth.helpers';

const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;

d('security service מול PostgreSQL', () => {
  const schema = `sectest_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  let app: INestApplication;
  let base: string;
  let adminToken: string;
  const KEY = 'test-internal-key-test-internal-key';

  // The security site authenticates the app's service-to-service hop on every endpoint.
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-internal-key': KEY, ...headers }, body: JSON.stringify(body) });

  beforeAll(async () => {
    process.env['INTERNAL_KEY'] = KEY;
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
      providers: [SecurityService],
    }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
    await app.listen(0);
    base = await app.getUrl();

    // Signup is admin-only: seed an admin directly (signup itself cannot bootstrap one) and sign in.
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash", "role") VALUES ('admin@test.local', $1, 'admin')`, [hashPassword('adminpass1')]);
    const adminLogin = await post('/api/auth/login', { email: 'admin@test.local', password: 'adminpass1' });
    adminToken = ((await adminLogin.json()) as { token: string }).token;
  }, 60000);

  afterAll(async () => {
    await app?.close();
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await c.end();
  });

  it('הרשמה: אנונימי 401, לא-מנהל 403, מנהל יוצר בלי סשן; התחברות, התנתקות ואינטרוספקציה', async () => {
    // Unauthenticated caller: no session token to validate -> 401.
    expect((await post('/api/auth/signup', { email: 'anon@test.local', password: 'password-1' })).status).toBe(401);

    const creds = { email: 'New@Test.local', password: 'password-1' };
    const signup = await post('/api/auth/signup', creds, { 'x-session-token': adminToken });
    expect(signup.status).toBe(201);
    const created = (await signup.json()) as { user: { id: number; email: string; role: string; mustChangePassword: boolean }; token?: string };
    expect(created.user).toMatchObject({ email: 'new@test.local', role: 'user', mustChangePassword: true });
    // No session is issued: the admin stays signed in as themselves, the new user signs in on their own.
    expect(created.token).toBeUndefined();

    // The new user signs in with the admin-chosen temporary password.
    const login = await post('/api/auth/login', creds);
    expect(login.status).toBe(200);
    const { token } = (await login.json()) as { token: string };
    expect(typeof token).toBe('string');

    const ok = await post('/api/internal/introspect', { token }, { 'x-internal-key': KEY });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { email: string }).email).toBe('new@test.local');

    // Authenticated but not an admin: 403, distinct from the unauthenticated 401.
    expect((await post('/api/auth/signup', { email: 'other@test.local', password: 'password-1' }, { 'x-session-token': token })).status).toBe(403);

    // No key / wrong key: 401, and the token is not validated. Direct anonymous calls to /api/auth are equally dead.
    expect((await fetch(`${base}/api/internal/introspect`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) })).status).toBe(401);
    expect((await post('/api/internal/introspect', { token }, { 'x-internal-key': 'wrong' })).status).toBe(401);
    expect((await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(creds) })).status).toBe(401);

    // Logout revokes: the exact token dies immediately.
    expect((await post('/api/auth/logout', {}, { 'x-session-token': token })).status).toBe(204);
    expect((await post('/api/internal/introspect', { token }, { 'x-internal-key': KEY })).status).toBe(401);
    expect((await fetch(`${base}/api/auth/me`, { headers: { 'x-session-token': token, 'x-internal-key': KEY } })).status).toBe(401);
  });

  it('סיסמה שגויה ננעלת אחרי 8 ניסיונות', async () => {
    const created = await post('/api/auth/signup', { email: 'lock@test.local', password: 'password-1' }, { 'x-session-token': adminToken });
    expect(created.status).toBe(201);
    for (let i = 0; i < 8; i++) {
      expect((await post('/api/auth/login', { email: 'lock@test.local', password: 'wrong-password' })).status).toBe(401);
    }
    expect((await post('/api/auth/login', { email: 'lock@test.local', password: 'password-1' })).status).toBe(429);
  });

  it('freeze חוסם יצירת משתמש (גם למנהל) והתחברות, ומשתחרר', async () => {
    // Independent fixture: this test's own user, created before the freeze.
    const seeded = await post('/api/auth/signup', { email: 'freeze-login@test.local', password: 'password-1' }, { 'x-session-token': adminToken });
    expect(seeded.status).toBe(201);
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "auth_control" ("key", "value") VALUES ('freeze', 'true') ON CONFLICT ("key") DO UPDATE SET "value" = 'true'`);
    // Freeze blocks auth writes at the service layer, so even an admin's signup is turned away.
    expect((await post('/api/auth/signup', { email: 'f@test.local', password: 'password-1' }, { 'x-session-token': adminToken })).status).toBe(503);
    expect((await post('/api/auth/login', { email: 'freeze-login@test.local', password: 'password-1' })).status).toBe(503);
    await ds.query(`UPDATE "auth_control" SET "value" = 'false' WHERE "key" = 'freeze'`);
    expect((await post('/api/auth/signup', { email: 'f@test.local', password: 'password-1' }, { 'x-session-token': adminToken })).status).toBe(201);
  });

  it('exchange מנפיק סשן למשתמש קיים בלבד, והטוקן נשמר כגיבוב בלבד', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('legacy@test.local', '!')`);
    const [{ id }] = (await ds.query(`SELECT "id" FROM "app_user" WHERE "email" = 'legacy@test.local'`)) as { id: number }[];
    const legacyHash = createHash('sha256').update(`legacy-token-${id}`).digest('hex');
    const missing = await post('/api/internal/exchange', { userId: id + 999, legacyTokenHash: legacyHash }, { 'x-internal-key': KEY });
    expect(missing.status).toBe(404);
    const res = await post('/api/internal/exchange', { userId: id, legacyTokenHash: legacyHash }, { 'x-internal-key': KEY });
    expect(res.status).toBe(200);
    const { token } = (await res.json()) as { token: string };
    const stored = (await ds.query(`SELECT "tokenHash" FROM "auth_session" WHERE "userId" = $1`, [id])) as { tokenHash: string }[];
    expect(stored.length).toBe(1);
    expect(stored[0]!.tokenHash).toBe(hashToken(token));
    expect(stored[0]!.tokenHash).not.toBe(token);
    expect((await post('/api/internal/introspect', { token }, { 'x-internal-key': KEY })).status).toBe(200);
  });

  it('exchange ממיר פעם אחת: מירוץ מנצל, סשן מת נדחה, ואחרי logout הטוקן הישן מת לצמיתות', async () => {
    const ds = app.get(DataSource);
    const [{ id }] = (await ds.query(`SELECT "id" FROM "app_user" WHERE "email" = 'legacy@test.local'`)) as { id: number }[];
    const legacyHash = createHash('sha256').update(`legacy-token-${id}-replay`).digest('hex');
    const first = await post('/api/internal/exchange', { userId: id, legacyTokenHash: legacyHash }, { 'x-internal-key': KEY });
    expect(first.status).toBe(200);
    const { token } = (await first.json()) as { token: string };
    // A racing same-cookie request while the minted session is live: reuse, not 401.
    const racing = await post('/api/internal/exchange', { userId: id, legacyTokenHash: legacyHash }, { 'x-internal-key': KEY });
    expect(racing.status).toBe(200);
    expect((await racing.json()) as { reused?: boolean }).toMatchObject({ reused: true });
    // After logout closes the legacy token, replaying it is dead forever.
    expect((await post('/api/auth/logout', {}, { 'x-session-token': token })).status).toBe(204);
    const replay = await post('/api/internal/exchange', { userId: id, legacyTokenHash: legacyHash }, { 'x-internal-key': KEY });
    expect(replay.status).toBe(401);
    const malformed = await post('/api/internal/exchange', { userId: id, legacyTokenHash: 'not-a-hash' }, { 'x-internal-key': KEY });
    expect(malformed.status).toBe(404);
  });
});
