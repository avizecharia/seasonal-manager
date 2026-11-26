import { AssistantLowStockDal } from '../Assistant/Dal/AssistantLowStock.dal';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from 'pg';
import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from '../database/data-source';
import { CategoryController } from '../Category/Control/Category.controll';
import { CategoryDal } from '../Category/Dal/Category.dal';
import { CategoryService } from '../Category/Service/Category.servise';
import { AuthController } from '../Auth/Control/Auth.controll';
import { AuthDal } from '../Auth/Dal/Auth.dal';
import { AuthMiddleware } from '../Auth/Helpers/Auth.middleware';
import { signSession } from '../Auth/Helpers/Auth.helpers';
import { AuthService } from '../Auth/Service/Auth.servise';
import { seedFixtures } from './fixtures';
import { ALL_ENTITIES } from '../entities/entities';
import { CustomerController } from '../Partners/Customer/Control/Customer.controll';
import { CustomerDal } from '../Partners/Customer/Dal/Customer.dal';
import { CustomerService } from '../Partners/Customer/Service/Customer.servise';
import { ExpenseController } from '../Expense/Control/Expense.controll';
import { ExpenseDal } from '../Expense/Dal/Expense.dal';
import { ExpenseService } from '../Expense/Service/Expense.servise';
import { PaymentController } from '../Payment/Control/Payment.controll';
import { PaymentDal } from '../Payment/Dal/Payment.dal';
import { PaymentService } from '../Payment/Service/Payment.servise';
import { SaleController } from '../Transactions/Sale/Control/Sale.controll';
import { SaleDal } from '../Transactions/Sale/Dal/Sale.dal';
import { SaleService } from '../Transactions/Sale/Service/Sale.servise';
import { PurchaseController } from '../Transactions/Purchase/Control/Purchase.controll';
import { PurchaseService } from '../Transactions/Purchase/Service/Purchase.servise';
import { PurchaseDal } from '../Transactions/Purchase/Dal/Purchase.dal';
import { InventoryController } from '../Inventory/Control/Inventory.controll';
import { InventoryDal } from '../Inventory/Dal/Inventory.dal';
import { InventoryService } from '../Inventory/Service/Inventory.servise';
import { ProductController } from '../Product/Control/Product.controll';
import { ProductDal } from '../Product/Dal/Product.dal';
import { ProductService } from '../Product/Service/Product.servise';
import { SeasonController } from '../Season/Control/Season.controll';
import { SeasonDal } from '../Season/Dal/Season.dal';
import { SeasonService } from '../Season/Service/Season.servise';
import { ClosingController } from '../Closing/Control/Closing.controll';
import { ClosingDal } from '../Closing/Dal/Closing.dal';
import { ClosingService } from '../Closing/Service/Closing.servise';
import { SummaryController } from '../Summary/Control/Summary.controll';
import { SummaryDal } from '../Summary/Dal/Summary.dal';
import { SummaryService } from '../Summary/Service/Summary.servise';
import { SupplierController } from '../Partners/Supplier/Control/Supplier.controll';
import { SupplierDal } from '../Partners/Supplier/Dal/Supplier.dal';
import { SupplierService } from '../Partners/Supplier/Service/Supplier.servise';

const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;

d('ארכיון, מחיקה והערות מול PostgreSQL', () => {
  const schema = `test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  let app: INestApplication;
  let base: string;

  const jsonHeaders = { 'content-type': 'application/json' };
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
      controllers: [AuthController, CategoryController, ClosingController, SummaryController, ExpenseController, PaymentController, SaleController, CustomerController, SeasonController, SupplierController, ProductController, InventoryController, PurchaseController],
      providers: [
        AuthService, AuthDal, CategoryService, CategoryDal, ClosingService, ClosingDal, SummaryService, SummaryDal, ExpenseService, ExpenseDal, PaymentService, PaymentDal,
        SaleService, SaleDal, CustomerService, CustomerDal, SeasonService, SeasonDal, SupplierService, SupplierDal, ProductService, ProductDal,
        InventoryService, InventoryDal, AssistantLowStockDal, PurchaseService, PurchaseDal,
      ],
    }).compile();
    app = mod.createNestApplication();
    const guard = new AuthMiddleware();
    app.use((req: never, res: never, next: never) => guard.use(req, res, next));
    await app.init();
    await seedFixtures(mod.get(DataSource), 1);
    globalThis.fetch = ((u: RequestInfo | URL, init?: RequestInit) =>
      realFetch(u, { ...init, headers: { cookie: `sid=${signSession(1)}`, ...(init?.headers as Record<string, string>) } })) as typeof fetch;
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

  const createCustomer = async (name: string) =>
    (await (await fetch(`${base}/customers`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ name }) })).json()).id as number;
  const customers = async (includeArchived = false) =>
    (await (await fetch(`${base}/customers${includeArchived ? '?includeArchived=true' : ''}`)).json()) as { id: number; archivedAt?: string | null }[];

  it('לקוח בלי היסטוריה נמחק לגמרי אחרי תצוגה מקדימה שאומרת מחיקה', async () => {
    const id = await createCustomer('בלי היסטוריה');
    const preview = await (await fetch(`${base}/customers/${id}/delete-preview`)).json();
    expect(preview).toMatchObject({ action: 'delete' });
    const result = await (await fetch(`${base}/customers/${id}`, { method: 'DELETE' })).json();
    expect(result).toMatchObject({ archived: false });
    expect((await customers()).map((c) => c.id)).not.toContain(id);
    const after = await fetch(`${base}/customers/${id}/delete-preview`);
    expect(after.status).toBe(404);
  });

  it('לקוח עם מכירה מועבר לארכיון, מוסתר מברירת המחדל ומשוחזר', async () => {
    const id = await createCustomer('עם מכירה');
    const ds = app.get(DataSource);
    const [box] = await ds.query(`SELECT id FROM box WHERE "productId" = 3 LIMIT 1`);
    const saleRes = await fetch(`${base}/sales`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ seasonId: 1, customerId: id, mode: 'on_spot', lines: [{ boxId: box.id, overridePrice: 7 }] }) });
    expect(saleRes.status).toBe(201);
    const preview = await (await fetch(`${base}/customers/${id}/delete-preview`)).json();
    expect(preview.action).toBe('archive');
    const result = await (await fetch(`${base}/customers/${id}`, { method: 'DELETE' })).json();
    expect(result).toMatchObject({ archived: true });
    expect((await customers()).map((c) => c.id)).not.toContain(id);
    const withArchived = await customers(true);
    expect(withArchived.find((c) => c.id === id)?.archivedAt).toBeTruthy();
    await fetch(`${base}/customers/${id}/restore`, { method: 'PATCH', headers: jsonHeaders });
    expect((await customers()).map((c) => c.id)).toContain(id);
  });

  it('הערות לקוח נשמרות ומנוקות', async () => {
    const id = await createCustomer('עם הערות');
    const set = await fetch(`${base}/customers/${id}/notes`, { method: 'PATCH', headers: jsonHeaders, body: JSON.stringify({ notes: 'משלם בסוף העונה' }) });
    expect(set.status).toBe(204);
    const row = (await customers()).find((c) => c.id === id) as { notes?: string };
    expect(row.notes).toBe('משלם בסוף העונה');
    await fetch(`${base}/customers/${id}/notes`, { method: 'PATCH', headers: jsonHeaders, body: JSON.stringify({ notes: '' }) });
    const cleared = (await customers()).find((c) => c.id === id) as { notes?: string | null };
    expect(cleared.notes == null || cleared.notes === '').toBe(true);
  });

  it('הערות מכירה חלות על כל שורות העסקה', async () => {
    const id = await createCustomer('עסקה עם הערות');
    const ds = app.get(DataSource);
    const boxes = await ds.query(`SELECT id FROM box WHERE "productId" IN (1, 2) ORDER BY id LIMIT 2`);
    const saleRes = await fetch(`${base}/sales`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ seasonId: 1, customerId: id, mode: 'on_spot', lines: boxes.map((b: { id: number }) => ({ boxId: b.id })) }) });
    expect(saleRes.status).toBe(201);
    const saleId = (await ds.query(`SELECT id FROM sale WHERE "customerId" = $1 ORDER BY id LIMIT 1`, [id]))[0].id as number;
    const set = await fetch(`${base}/sales/${saleId}/notes`, { method: 'PATCH', headers: jsonHeaders, body: JSON.stringify({ notes: 'אספקה ביום שישי' }) });
    expect(set.status).toBe(204);
    const notes = await ds.query(`SELECT notes FROM sale WHERE "customerId" = $1`, [id]);
    expect(notes.length).toBeGreaterThan(0);
    expect(notes.every((r: { notes: string }) => r.notes === 'אספקה ביום שישי')).toBe(true);
  });

  it('מוצר עם מלאי מועבר לארכיון ומוסתר מהרשימה', async () => {
    const preview = await (await fetch(`${base}/products/3/delete-preview`)).json();
    expect(preview.action).toBe('archive');
    const result = await (await fetch(`${base}/products/3`, { method: 'DELETE' })).json();
    expect(result).toMatchObject({ archived: true });
    const list = (await (await fetch(`${base}/products?seasonId=1`)).json()) as { id: number }[];
    expect(list.map((p) => p.id)).not.toContain(3);
    const withArchived = (await (await fetch(`${base}/products?seasonId=1&includeArchived=true`)).json()) as { id: number; archivedAt?: string | null }[];
    expect(withArchived.find((p) => p.id === 3)?.archivedAt).toBeTruthy();
  });
});
