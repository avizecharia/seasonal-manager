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
import { hashToken } from './auth.helpers';

const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;

d('security service מול PostgreSQL', () => {
  const schema = `sectest_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  let app: INestApplication;
  let base: string;
  const KEY = 'test-internal-key-test-internal-key';

  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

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
  }, 60000);

  afterAll(async () => {
    await app?.close();
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await c.end();
  });

  it('הרשמה, התחברות, התנתקות מנתקת באמת, ואינטרוספקציה מזהה וחוסמת', async () => {
    const creds = { email: 'New@Test.local', password: 'password-1' };
    const signup = await post('/api/auth/signup', creds);
    expect(signup.status).toBe(201);
    const { token } = (await signup.json()) as { token: string };
    expect(typeof token).toBe('string');

    const ok = await post('/api/internal/introspect', { token }, { 'x-internal-key': KEY });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { email: string }).email).toBe('new@test.local');

    // No key / wrong key: 401, and the token is not validated.
    expect((await post('/api/internal/introspect', { token })).status).toBe(401);
    expect((await post('/api/internal/introspect', { token }, { 'x-internal-key': 'wrong' })).status).toBe(401);

    // Login with the same credentials works (migrated-style hash path).
    const login = await post('/api/auth/login', creds);
    expect(login.status).toBe(200);

    // Logout revokes: the exact token dies immediately.
    expect((await post('/api/auth/logout', {}, { 'x-session-token': token })).status).toBe(204);
    expect((await post('/api/internal/introspect', { token }, { 'x-internal-key': KEY })).status).toBe(401);
    expect((await fetch(`${base}/api/auth/me`, { headers: { 'x-session-token': token } })).status).toBe(401);
  });

  it('סיסמה שגויה ננעלת אחרי 8 ניסיונות', async () => {
    await post('/api/auth/signup', { email: 'lock@test.local', password: 'password-1' });
    for (let i = 0; i < 8; i++) {
      expect((await post('/api/auth/login', { email: 'lock@test.local', password: 'wrong-password' })).status).toBe(401);
    }
    expect((await post('/api/auth/login', { email: 'lock@test.local', password: 'password-1' })).status).toBe(429);
  });

  it('freeze חוסם הרשמה והתחברות ומשתחרר', async () => {
    const ds = app.get(DataSource);
    await ds.query(`INSERT INTO "auth_control" ("key", "value") VALUES ('freeze', 'true') ON CONFLICT ("key") DO UPDATE SET "value" = 'true'`);
    expect((await post('/api/auth/signup', { email: 'f@test.local', password: 'password-1' })).status).toBe(503);
    expect((await post('/api/auth/login', { email: 'lock@test.local', password: 'password-1' })).status).toBe(503);
    await ds.query(`UPDATE "auth_control" SET "value" = 'false' WHERE "key" = 'freeze'`);
    expect((await post('/api/auth/signup', { email: 'f@test.local', password: 'password-1' })).status).toBe(201);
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
