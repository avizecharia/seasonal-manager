import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from 'pg';
import { DataSource } from 'typeorm';
import { BusinessBackup } from '@seasonal-manager/shared-types';
import { buildDataSourceOptions } from '../database/data-source';
import { AuthController } from '../Auth/Control/Auth.controll';
import { AuthDal } from '../Auth/Dal/Auth.dal';
import { AuthMiddleware } from '../Auth/Helpers/Auth.middleware';
import { signSession } from '../Auth/Helpers/Auth.helpers';
import { AuthService } from '../Auth/Service/Auth.servise';
import { SeedService } from '../database/seed.service';
import { ALL_ENTITIES } from '../entities/entities';
import { ExportController } from '../Export/Control/Export.controll';
import { ExportDal } from '../Export/Dal/Export.dal';
import { ExportService } from '../Export/Service/Export.servise';

const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;

d('ייצוא גיבוי מול PostgreSQL', () => {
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
      controllers: [AuthController, ExportController],
      providers: [AuthService, AuthDal, ExportService, ExportDal, SeedService],
    }).compile();
    app = mod.createNestApplication();
    const guard = new AuthMiddleware();
    app.use((req: never, res: never, next: never) => guard.use(req, res, next));
    await app.init();
    await mod.get(SeedService).seed(1);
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

  it('הגיבוי כולל את כל נתוני המשתמש עם גרסה ותאריך', async () => {
    const res = await fetch(`${base}/export`);
    expect(res.status).toBe(200);
    const backup = (await res.json()) as BusinessBackup;
    expect(backup.app).toBe('seasonal-manager');
    expect(backup.version).toBe(1);
    expect(backup.exportedAt).toBeTruthy();
    const d = backup.data;
    expect(d.categories.length).toBe(2);
    expect(d.seasons.length).toBe(2);
    expect(d.suppliers.length).toBe(4);
    expect(d.products.length).toBe(8);
    expect(d.goodsReceipts.length).toBe(4);
    expect(d.boxes.length).toBe(8);
    expect(d.customers.length).toBe(0);
    expect(d.sales.length).toBe(0);
    expect(d.payments.length).toBe(0);
    expect(d.expenses.length).toBe(0);
  });

  it('משתמש אחר מקבל גיבוי ריק ובלי התחברות 401', async () => {
    const signup = await realFetch(`${base}/auth/signup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'b@test.local', password: '12345678' }),
    });
    expect(signup.status).toBe(201);
    const cookieB = (signup.headers.get('set-cookie') ?? '').split(';')[0];
    const res = await realFetch(`${base}/export`, { headers: { cookie: cookieB } });
    const backup = (await res.json()) as BusinessBackup;
    expect(Object.values(backup.data).every((rows) => Array.isArray(rows) && rows.length === 0)).toBe(true);
    expect((await realFetch(`${base}/export`)).status).toBe(401);
  });
});
