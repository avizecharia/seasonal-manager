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

d('עריכת עלות הוצאת סחורה מול PostgreSQL', () => {
  const schema = `test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  let app: INestApplication;
  let base: string;

  const jsonHeaders = { 'content-type': 'application/json' };
  const createPurchase = (body: unknown) =>
    fetch(`${base}/purchases`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify(body) });
  const activate = (id: number) => fetch(`${base}/purchases/${id}/activate`, { method: 'PATCH', headers: jsonHeaders });
  const arrive = async (purchaseId: number, lineId: number, boxCount: number) =>
    fetch(`${base}/purchases/${purchaseId}/lines/${lineId}/arrive`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ boxCount, expectedRevision: (await app.get(DataSource).query('SELECT revision FROM purchase WHERE id=$1', [purchaseId]))[0]?.revision ?? 0 }) });
  const listPurchases = async (seasonId: number) => (await fetch(`${base}/purchases?seasonId=${seasonId}`)).json();
  type LineInput = { productId: number; boxCount: number; itemsPerBox: number };
  const mkArrived = async (seasonId: number, supplierId: number, type: string, terms: Record<string, unknown>, line: LineInput) => {
    const { unitCost, ...rest } = terms;
    const body = { seasonId, supplierId, type, ...rest };
    const res = await createPurchase({ ...body, lines: [{ ...line, ...(type === 'regular' ? { unitCost: unitCost ?? 10 } : {}) }] });
    const purchase = await res.json();
    await activate(purchase.id);
    const arriveRes = await arrive(purchase.id, purchase.lines[0].id, line.boxCount);
    return { purchase, arriveRes, result: await arriveRes.json() };
  };
  /** Regular purchase priced per box (no unit cost), fully arrived. */
  const mkBoxPriced = async (seasonId: number, supplierId: number, boxPrice: number, line: LineInput) => {
    const purchase = await (await createPurchase({ seasonId, supplierId, type: 'regular', lines: [{ ...line, boxPrice }] })).json();
    await activate(purchase.id);
    await arrive(purchase.id, purchase.lines[0].id, line.boxCount);
    return { purchase };
  };
  const inventory = async (seasonId: number) => (await fetch(`${base}/inventory?seasonId=${seasonId}`)).json();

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

  const patchCost = (receiptId: number, body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}/expenses/goods/${receiptId}`, { method: 'PATCH', headers: { ...jsonHeaders, ...headers }, body: JSON.stringify(body) });
  const expenses = async (seasonId: number) => (await fetch(`${base}/expenses?seasonId=${seasonId}`)).json();
  const costs = async (receiptId: number, purchaseId: number) => {
    const ds = app.get(DataSource);
    const [receipt] = await ds.query(`SELECT "unitCost" FROM goods_receipt WHERE id = $1`, [receiptId]);
    const lines = await ds.query(`SELECT "unitCost" FROM purchase_line WHERE "purchaseId" = $1 ORDER BY id`, [purchaseId]);
    return { receipt: Number(receipt.unitCost), lines: lines.map((l: { unitCost: string | null }) => (l.unitCost == null ? null : Number(l.unitCost))) };
  };
  const receiptOf = async (purchaseId: number) => (await app.get(DataSource).query(`SELECT id FROM goods_receipt WHERE "purchaseId" = $1 ORDER BY id`, [purchaseId])).map((r: { id: number }) => r.id as number);

  it('עריכת עלות ליחידה מעדכנת קבלה, שורת רכישה, הוצאה וסיכום, ולא משנה מחירי מכירה', async () => {
    const { purchase } = await mkArrived(1, 2, 'regular', { unitCost: 10 }, { productId: 3, boxCount: 2, itemsPerBox: 20 });
    const [receiptId] = await receiptOf(purchase.id);
    const ds = app.get(DataSource);
    const customerId = (await (await fetch(`${base}/customers`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ name: 'קונה עלות' }) })).json()).id;
    const [box] = (await ds.query(`SELECT id FROM box WHERE "goodsReceiptId" = $1 ORDER BY id LIMIT 1`, [receiptId])).map((b: { id: number }) => ({ boxId: b.id }));
    await fetch(`${base}/sales`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ seasonId: 1, customerId, mode: 'on_spot', lines: [{ boxId: box.boxId, overridePrice: 7 }] }) });
    const salesBefore = await ds.query(`SELECT id, quantity, "overridePrice" FROM sale ORDER BY id`);
    const row = (await expenses(1)).find((e: { id: number }) => e.id === -receiptId);
    expect(row).toMatchObject({ amount: 400, unitCost: 10, itemCount: 40, kind: 'goods' });
    const before = await (await fetch(`${base}/summary?seasonId=1`)).json();

    const res = await patchCost(receiptId, { unitCost: 12.5 });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: -receiptId, amount: 500, unitCost: 12.5, itemCount: 40 });
    expect(await costs(receiptId, purchase.id)).toEqual({ receipt: 12.5, lines: [12.5] });
    expect((await expenses(1)).find((e: { id: number }) => e.id === -receiptId).amount).toBe(500);
    expect(await ds.query(`SELECT id, quantity, "overridePrice" FROM sale ORDER BY id`)).toEqual(salesBefore);
    const after = await (await fetch(`${base}/summary?seasonId=1`)).json();
    expect(after.goodsCost - before.goodsCost).toBeCloseTo(100, 2);
    expect(after.revenue).toBeCloseTo(before.revenue, 2);
  });

  it('עריכה משנה רק את השורה של אותה קבלה ולא קבלות אחרות של אותה רכישה', async () => {
    const body = { seasonId: 1, supplierId: 2, type: 'regular', lines: [
      { productId: 3, boxCount: 1, itemsPerBox: 10, unitCost: 5 },
      { productId: 4, boxCount: 1, itemsPerBox: 10, unitCost: 6 },
    ] };
    const purchase = await (await createPurchase(body)).json();
    await activate(purchase.id);
    for (const line of purchase.lines) expect((await arrive(purchase.id, line.id, 1)).status).toBe(201);
    const [first, second] = await receiptOf(purchase.id);
    expect((await patchCost(first, { unitCost: 9 })).status).toBe(200);
    const ds = app.get(DataSource);
    const [r2] = await ds.query(`SELECT "unitCost" FROM goods_receipt WHERE id = $1`, [second]);
    expect(Number(r2.unitCost)).toBe(6);
    const lines = await ds.query(`SELECT "productId", "unitCost" FROM purchase_line WHERE "purchaseId" = $1 ORDER BY "productId"`, [purchase.id]);
    expect(lines.map((l: { unitCost: string }) => Number(l.unitCost))).toEqual([9, 6]);
  });

  it('עלות לא תקינה נדחית ושום דבר לא משתנה', async () => {
    const { purchase } = await mkArrived(1, 2, 'regular', { unitCost: 10 }, { productId: 3, boxCount: 1, itemsPerBox: 5 });
    const [receiptId] = await receiptOf(purchase.id);
    for (const bad of [{ unitCost: 0 }, { unitCost: -3 }, { unitCost: 'abc' }, {}, { unitCost: 2_000_000 }])
      expect((await patchCost(receiptId, bad)).status).toBe(400);
    expect(await costs(receiptId, purchase.id)).toEqual({ receipt: 10, lines: [10] });
  });

  it('קונסיגנציה לא ניתנת לעריכת עלות', async () => {
    const { purchase } = await mkArrived(2, 4, 'consignment', { consignmentPercent: 20 }, { productId: 7, boxCount: 1, itemsPerBox: 10 });
    const [receiptId] = await receiptOf(purchase.id);
    expect((await patchCost(receiptId, { unitCost: 5 })).status).toBe(404);
    const [r] = await app.get(DataSource).query(`SELECT "unitCost" FROM goods_receipt WHERE id = $1`, [receiptId]);
    expect(r.unitCost).toBeNull();
  });

  it('משתמש אחר לא יכול לערוך את העלות', async () => {
    const { purchase } = await mkArrived(1, 2, 'regular', { unitCost: 10 }, { productId: 3, boxCount: 1, itemsPerBox: 5 });
    const [receiptId] = await receiptOf(purchase.id);
    const res = await patchCost(receiptId, { unitCost: 99 }, { cookie: `sid=${signSession(2)}` });
    expect([401, 403, 404]).toContain(res.status);
    expect(await costs(receiptId, purchase.id)).toEqual({ receipt: 10, lines: [10] });
  });

  it('רשימת ההוצאות: רכישה במחיר לארגז מוצגת כמחיר x ארגזים, כמו הסיכום וחוב הספק', async () => {
    const before = await (await fetch(`${base}/summary?seasonId=1`)).json();
    const { purchase } = await mkBoxPriced(1, 2, 100, { productId: 3, boxCount: 5, itemsPerBox: 20 });
    const [receiptId] = await receiptOf(purchase.id);
    const row = (await expenses(1)).find((e: { id: number }) => e.id === -receiptId);
    expect(row).toMatchObject({ amount: 500, itemCount: 100, boxCount: 5, boxPrice: 100, kind: 'goods' });
    const after = await (await fetch(`${base}/summary?seasonId=1`)).json();
    expect(after.goodsCost - before.goodsCost).toBeCloseTo(500, 2);
  });

  it('עריכת מחיר לארגז שומרת על בסיס המחיר ומעדכנת קבלה, שורה והוצאה', async () => {
    const { purchase } = await mkBoxPriced(1, 2, 100, { productId: 3, boxCount: 3, itemsPerBox: 10 });
    const [receiptId] = await receiptOf(purchase.id);
    const res = await patchCost(receiptId, { boxPrice: 120 });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: -receiptId, amount: 360, boxPrice: 120, boxCount: 3 });
    const ds = app.get(DataSource);
    const [r] = await ds.query(`SELECT "unitCost", "boxPrice" FROM goods_receipt WHERE id = $1`, [receiptId]);
    expect([r.unitCost, Number(r.boxPrice)]).toEqual([null, 120]);
    const [l] = await ds.query(`SELECT "unitCost", "boxPrice" FROM purchase_line WHERE "purchaseId" = $1`, [purchase.id]);
    expect([l.unitCost, Number(l.boxPrice)]).toEqual([null, 120]);
  });

  it('בסיס מחיר לא מתחלף בעריכה: עלות ליחידה על קבלה במחיר ארגז נדחית, ולהפך', async () => {
    const box = await mkBoxPriced(1, 2, 100, { productId: 3, boxCount: 2, itemsPerBox: 10 });
    const [boxReceipt] = await receiptOf(box.purchase.id);
    expect((await patchCost(boxReceipt, { unitCost: 5 })).status).toBe(400);
    const unit = await mkArrived(1, 2, 'regular', { unitCost: 10 }, { productId: 3, boxCount: 2, itemsPerBox: 10 });
    const [unitReceipt] = await receiptOf(unit.purchase.id);
    expect((await patchCost(unitReceipt, { boxPrice: 50 })).status).toBe(400);
    const ds = app.get(DataSource);
    const [r] = await ds.query(`SELECT "unitCost", "boxPrice" FROM goods_receipt WHERE id = $1`, [boxReceipt]);
    expect([r.unitCost, Number(r.boxPrice)]).toEqual([null, 100]);
    const [u] = await ds.query(`SELECT "unitCost", "boxPrice" FROM goods_receipt WHERE id = $1`, [unitReceipt]);
    expect([Number(u.unitCost), u.boxPrice]).toEqual([10, null]);
  });

  it('קבלה שלא קיימת מחזירה 404', async () => {
    expect((await patchCost(999999, { unitCost: 3 })).status).toBe(404);
  });
});
