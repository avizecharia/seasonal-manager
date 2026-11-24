import { AssistantLowStockDal } from '../Assistant/Dal/AssistantLowStock.dal';
import { TransactionIdentity1763310001000 } from '../database/1763310001000-TransactionIdentity';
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


  const call = async (path: string, method = 'GET', data?: unknown) => {
    const r = await fetch(`${base}${path}`, { method, headers: jsonHeaders, ...(data ? { body: JSON.stringify(data) } : {}) });
    const text = await r.text(); let value; try { value = text ? JSON.parse(text) : null; } catch { value = text; }
    return { status: r.status, value };
  };
  it('payment attribution, pending checks and two same-year seasons reconcile without changing dates', async () => {
    const id = await createCustomer('season-account');
    expect((await call('/payments', 'POST', { customerId: id, seasonId: 1, method: 'cash', amount: 100, paidAt: Date.parse('2026-11-16T00:00:00Z') })).status).toBe(201);
    expect((await call('/payments', 'POST', { customerId: id, seasonId: 2, method: 'check', amount: 40, paidAt: Date.parse('2026-11-16T00:00:00Z'), dueDate: Date.parse('2026-12-01T00:00:00Z') })).status).toBe(201);
    const account = (await call(`/payments/customer/${id}/account`)).value;
    expect(account.balance).toBe(-100);
    expect(account.seasons).toEqual(expect.arrayContaining([expect.objectContaining({ seasonId: 1, balance: -100 }), expect.objectContaining({ seasonId: 2, balance: 0, pendingChecks: 40 })]));
    const pending = account.seasons.find((s: any) => s.seasonId === 2).payments[0];
    expect(pending.paidAt).toBe(Date.parse('2026-11-16T00:00:00Z'));
    await call(`/payments/${pending.id}/redeem`, 'PATCH');
    expect((await call(`/payments/customer/${id}/account`)).value.balance).toBe(-140);
    expect((await call('/payments', 'POST', { customerId: id, method: 'cash', amount: 10, paidAt: Date.parse('2026-11-16T00:00:00Z') })).status).toBe(400);
    expect((await call('/payments', 'POST', { customerId: id, seasonId: 999999, method: 'cash', amount: 10, paidAt: Date.parse('2026-11-16T00:00:00Z') })).status).toBe(404);
  });
  it('supplier seasonal balances match the unchanged settlement formula, including consignment and prior-season payment', async () => {
    const customerId = await createCustomer('supplier-season-check');
    const stock = (await call('/inventory?seasonId=1')).value;
    const box = stock.find((b: any) => b.goodsType === 'consignment' && b.supplierName === 'מטעי הגליל');
    expect(box).toBeTruthy();
    await call('/sales', 'POST', { seasonId: 1, customerId, mode: 'pre_order', status: 'active', lines: [{ boxId: box.boxId, overridePrice: 10 }] });
    const payment = await call('/payments/supplier', 'POST', { supplierId: 2, seasonId: 2, amount: 30, paidAt: Date.parse('2026-11-16T00:00:00Z') });
    expect(payment.status).toBe(201);
    const old = (await call('/suppliers/settlements')).value;
    for (const id of [1, 2, 3, 4]) {
      const account = (await call(`/payments/supplier/${id}/account`)).value;
      expect(account.balance).toBe(old.find((s: any) => s.supplierId === id).balance);
    }
    const account = (await call('/payments/supplier/2/account')).value;
    expect(account.seasons.find((s: any) => s.seasonId === 1).charges).toBe(box.itemCount * 10 * 0.25);
    expect(account.seasons.find((s: any) => s.seasonId === 2)).toMatchObject({ paid: 30, balance: -30 });
  });
  it('100 to 90 before receipt, concurrent receipt creates cartons once, then edit and stale retry blocked', async () => {
    const input = { seasonId: 1, supplierId: 1, type: 'regular', status: 'active', lines: [{ productId: 1, boxCount: 100, itemsPerBox: 2, unitCost: 3 }] };
    const p = (await call('/purchases', 'POST', input)).value;
    expect(p.id).toBeTruthy();
    const updated = await call(`/purchases/${p.id}`, 'PATCH', { ...input, expectedRevision: p.revision, lines: [{ ...input.lines[0], boxCount: 90 }] });
    expect(updated.status).toBe(200);
    const q = updated.value;
    const path = `/purchases/${q.id}/lines/${q.lines[0].id}/arrive`;
    const requests = await Promise.all([call(path, 'POST', { boxCount: 90, expectedRevision: q.revision }), call(path, 'POST', { boxCount: 90, expectedRevision: q.revision })]);
    expect(requests.map((r) => r.status).sort()).toEqual([201, 409]);
    const ds = app.get(DataSource);
    const [{ count }] = await ds.query('SELECT count(*)::int count FROM box b JOIN goods_receipt r ON r.id=b."goodsReceiptId" WHERE r."purchaseId"=$1', [q.id]);
    expect(count).toBe(90);
    expect((await call(`/purchases/${q.id}`, 'PATCH', { ...input, expectedRevision: q.revision })).status).toBe(409);
    const supplier = (await call('/payments/supplier/1/account')).value;
    expect(supplier.seasons.find((s: any) => s.seasonId === 1).charges).toBeGreaterThanOrEqual(540);
    const list = (await call('/purchases?seasonId=1')).value;
    const done = list.find((r: any) => r.id === q.id);
    expect((await call(`/purchases/${q.id}`, 'PATCH', { ...input, expectedRevision: done.revision })).status).toBe(400);
  });
  it('active multi-box order edit updates all rows and reservation atomically; delivered orders cannot edit', async () => {
    const id = await createCustomer('order-edit');
    const inventory = (await call('/inventory?seasonId=1')).value;
    const boxes = inventory.filter((b: any) => b.productName === inventory[0].productName).slice(0,2);
    expect(boxes).toHaveLength(2);
    const input = { seasonId: 1, customerId: id, mode: 'pre_order', status: 'active', lines: boxes.map((b: any) => ({ boxId: b.boxId, overridePrice: 5 })) };
    expect((await call('/sales', 'POST', input)).status).toBe(201);
    const list = (await call('/sales?seasonId=1')).value.filter((s: any) => s.customerName === 'order-edit');
    const anchor = Math.min(...list.map((s: any) => s.id));
    const group = list[0].groupId;
    const before = (await call(`/sales/${anchor}/edit`)).value;
    const other = await createCustomer('new-order-owner');
    const body = { ...before.input, customerId: other, lines: [before.input.lines[0]] };
    const results = await Promise.all([call(`/sales/${anchor}`, 'PATCH', body), call(`/sales/${anchor}`, 'PATCH', body)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const rows = (await call('/sales?seasonId=1')).value.filter((s: any) => s.groupId === group);
    expect(rows).toHaveLength(1); expect(rows[0].customerName).toBe('new-order-owner');
    const stock = (await call('/inventory?seasonId=1')).value;
    expect(stock.some((b: any) => b.boxId === before.input.lines[1].boxId)).toBe(true);
    expect(stock.some((b: any) => b.boxId === before.input.lines[0].boxId)).toBe(false);
    await call(`/sales/${anchor}/group/pickup`, 'PATCH');
    const latest = (await call('/sales?seasonId=1')).value.find((s: any) => s.id === anchor);
    expect((await call(`/sales/${anchor}`, 'PATCH', { ...body, expectedRevision: latest.revision })).status).toBe(400);
  });
  it('pickup queued behind an expanding edit delivers every replacement row', async () => {
    const customerId = await createCustomer('queued-pickup');
    const stock = (await call('/inventory?seasonId=1')).value;
    const boxes = stock.filter((b: any) => b.productName === stock[0].productName).slice(0, 3);
    expect(boxes).toHaveLength(3);
    await call('/sales', 'POST', { seasonId: 1, customerId, mode: 'pre_order', status: 'active', lines: [{ boxId: boxes[0].boxId }] });
    const row = (await call('/sales?seasonId=1')).value.find((r: any) => r.customerName === 'queued-pickup');
    const before = (await call(`/sales/${row.id}/edit`)).value;
    const ds = app.get(DataSource); const gate = ds.createQueryRunner();
    await gate.connect(); await gate.startTransaction();
    await gate.query('SELECT id FROM sale WHERE id=$1 FOR UPDATE', [row.id]);
    const editing = call(`/sales/${row.id}`, 'PATCH', { ...before.input, lines: boxes.map((b: any) => ({ boxId: b.boxId })) });
    // The edit owns the immutable group lock but waits on our row gate.
    for (let i = 0; i < 100; i++) {
      const [{ n }] = await ds.query(`SELECT count(*)::int n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'`);
      if (n > 0) break;
      await new Promise((r) => setTimeout(r, 5));
    }
    const pickup = call(`/sales/${row.id}/group/pickup`, 'PATCH');
    await new Promise((r) => setTimeout(r, 20));
    await gate.commitTransaction(); await gate.release();
    expect((await editing).status).toBe(200); expect((await pickup).status).toBe(204);
    const rows = (await call('/sales?seasonId=1')).value.filter((r: any) => r.groupId === row.groupId);
    expect(rows).toHaveLength(3); expect(rows.every((r: any) => r.pickedUp)).toBe(true);
  });
  it('legacy identity migration preserves all business values and exact original groups', async () => {
    const ds = app.get(DataSource); const q = ds.createQueryRunner();
    await q.connect(); await q.startTransaction();
    try {
      const fields = 'id, "userId", "seasonId", "customerId", "boxId", mode, status, "pickedUp", "overridePrice", notes, "createdAt"';
      const before = await q.query(`SELECT ${fields} FROM sale ORDER BY id`);
      expect(before.length).toBeGreaterThan(1);
      const migration = new TransactionIdentity1763310001000();
      await migration.down(q); await migration.up(q);
      expect(await q.query(`SELECT ${fields} FROM sale ORDER BY id`)).toEqual(before);
      const bad = await q.query(`SELECT "userId", "customerId", mode, "createdAt" FROM sale GROUP BY 1,2,3,4 HAVING count(DISTINCT "transactionId") <> 1`);
      expect(bad).toEqual([]);
      const missing = await q.query('SELECT id FROM sale WHERE "transactionId" IS NULL');
      expect(missing).toEqual([]);
    } finally { await q.rollbackTransaction(); await q.release(); }
  });
});
