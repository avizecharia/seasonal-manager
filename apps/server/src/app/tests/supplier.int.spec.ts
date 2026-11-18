import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from 'pg';
import { DataSource } from 'typeorm';
import { Supplier } from '@seasonal-manager/shared-types';
import { buildDataSourceOptions } from '../database/data-source';
import { AuthController } from '../Auth/Control/Auth.controll';
import { AuthDal } from '../Auth/Dal/Auth.dal';
import { AuthMiddleware } from '../Auth/Helpers/Auth.middleware';
import { signSession } from '../Auth/Helpers/Auth.helpers';
import { AuthService } from '../Auth/Service/Auth.servise';
import { seedFixtures } from './fixtures';
import { ALL_ENTITIES } from '../entities/entities';
import { SupplierController } from '../Partners/Supplier/Control/Supplier.controll';
import { SupplierDal } from '../Partners/Supplier/Dal/Supplier.dal';
import { SupplierService } from '../Partners/Supplier/Service/Supplier.servise';

const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;

d('יצירת ספק מול PostgreSQL', () => {
  const schema = `test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  let app: INestApplication;
  let base: string;

  const realFetch = globalThis.fetch;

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
      controllers: [AuthController, SupplierController],
      providers: [AuthService, AuthDal, SupplierService, SupplierDal],
    }).compile();
    app = mod.createNestApplication();
    const guard = new AuthMiddleware();
    app.use((req: never, res: never, next: never) => guard.use(req, res, next));
    await app.init();
    await seedFixtures(mod.get(DataSource), 1);
    // User creation is admin-only: user 1 (whose cookie the wrapped fetch carries) must be an admin to sign up user B below.
    await mod.get(DataSource).query(`UPDATE "app_user" SET "role" = 'admin' WHERE "id" = 1`);
    globalThis.fetch = ((url: RequestInfo | URL, init?: RequestInit) =>
      realFetch(url, { ...init, headers: { cookie: `sid=${signSession(1)}`, ...(init?.headers as Record<string, string>) } })) as typeof fetch;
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

  it('יוצר ספק ומציג אותו ברשימה', async () => {
    const res = await fetch(`${base}/suppliers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'ספק חדש', phone: '050-1234567' }),
    });
    expect(res.status).toBe(201);
    const created = (await res.json()) as Supplier;
    expect(created.name).toBe('ספק חדש');
    expect(created.phone).toBe('050-1234567');
    const list = ((await (await fetch(`${base}/suppliers`)).json()) as Supplier[]).map((s) => s.name);
    expect(list).toContain('ספק חדש');
  });

  it('דוחף שם קצר ובלי התחברות מחזיר 401', async () => {
    const bad = await fetch(`${base}/suppliers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'x' }),
    });
    expect(bad.status).toBe(400);
    const anon = await realFetch(`${base}/suppliers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'ספק אחר' }),
    });
    expect(anon.status).toBe(401);
  });

  it('משתמש אחר לא רואה את הספק שנוצר', async () => {
    // Signup is admin-only: user 1's admin cookie (added by the wrapped fetch) creates user B.
    // The response carries no session cookie - the admin stays signed in as themselves.
    const signup = await fetch(`${base}/auth/signup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'b@test.local', password: '12345678' }),
    });
    expect(signup.status).toBe(201);
    expect(signup.headers.get('set-cookie')).toBeNull();
    // User B signs in with the admin-chosen password to get their own session.
    const login = await realFetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'b@test.local', password: '12345678' }),
    });
    expect(login.status).toBe(200);
    const cookieB = (login.headers.get('set-cookie') ?? '').split(';')[0];
    const res = await realFetch(`${base}/suppliers`, { headers: { cookie: cookieB } });
    const list = (await res.json()) as Supplier[];
    expect(list.some((s) => s.name === 'ספק חדש')).toBe(false);
  });
});
