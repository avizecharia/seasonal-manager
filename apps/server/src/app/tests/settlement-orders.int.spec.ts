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

d('API מול PostgreSQL', () => {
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


  describe('לקוחות וספקים - שם ייחודי ומייל', () => {
    const json = { 'content-type': 'application/json' };
    const postJson = (path: string, body: unknown) => fetch(`${base}${path}`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, ...(body as object) }) });

    it('שם לקוח כפול נדחה, ומייל תקין נשמר', async () => {
      const first = await postJson('/customers', { name: 'לקוח ייחודי', email: 'uni@test.local' });
      expect(first.status).toBe(201);
      expect((await first.json()).email).toBe('uni@test.local');
      const dup = await postJson('/customers', { name: 'לקוח ייחודי' });
      expect(dup.status).toBe(400);
      expect((await dup.json()).message).toBe('לקוח בשם זה כבר קיים');
      expect((await postJson('/customers', { name: 'לקוח מייל לא תקין', email: 'not-an-email' })).status).toBe(400);
    });

    it('שם ספק כפול נדחה, ומייל תקין נשמר', async () => {
      const first = await postJson('/suppliers', { name: 'ספק ייחודי נטו', email: 'sup@test.local' });
      expect(first.status).toBe(201);
      expect((await first.json()).email).toBe('sup@test.local');
      const dup = await postJson('/suppliers', { name: 'ספק ייחודי נטו' });
      expect(dup.status).toBe(400);
      expect((await dup.json()).message).toBe('ספק בשם זה כבר קיים');
    });
  });

  describe('התחשבנות קונסיגנציה עם הספק', () => {
    const json = { 'content-type': 'application/json' };
    const settlement = async (name: string) => { const r = await fetch(`${base}/suppliers/settlements`); if (!r.ok) throw new Error(await r.text()); return (await r.json()).find((s: { supplierName: string }) => s.supplierName === name); };
    const newCustomer = async () =>
      (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name: `לקוח קונסיגנציה ${Math.random()}` }) })).json()).id as number;
    const sell = (customerId: number, boxId: number, mode: string, overridePrice?: number) =>
      fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, mode, lines: [{ boxId, overridePrice }] }) });
    const receive = async (supplierId: number, productId: number, consignmentPercent?: number) => {
      const { arriveRes } = consignmentPercent
        ? await mkArrived(1, supplierId, 'consignment', { consignmentPercent }, { productId, boxCount: 1, itemsPerBox: 50 })
        : await mkArrived(1, supplierId, 'regular', { unitCost: 10 }, { productId, boxCount: 1, itemsPerBox: 50 });
      expect(arriveRes.status).toBe(201);
      const rows = await inventory(1);
      return rows.reduce((latest: { boxId: number }, r: { boxId: number }) => (r.boxId > latest.boxId ? r : latest));
    };

    it('מכירה של סחורת קונסיגנציה יוצרת חוב לספק לפי האחוז, וההפרש הוא הרווח', async () => {
      const before = await settlement('מטעי הגליל');
      const box = await receive(2, 3, 20);
      const sold = box.itemCount * 40;
      expect((await sell(await newCustomer(), box.boxId, 'on_spot', 40)).status).toBe(201);
      const after = await settlement('מטעי הגליל');
      expect(after.soldAmount - before.soldAmount).toBeCloseTo(sold);
      expect(after.owedAmount - before.owedAmount).toBeCloseTo(sold * 0.2);
      expect(after.profit - before.profit).toBeCloseTo(sold * 0.8);
      expect(after.balance - before.balance).toBeCloseTo(sold * 0.2);
    });

    it('הזמנת טיוטה של סחורת קונסיגנציה לא מגדילה חוב לספק, ואחרי הפעלה היא נספרת', async () => {
      const before = await settlement('מטעי הגליל');
      const box = await receive(2, 3, 20);
      const customerId = await newCustomer();
      const draft = await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, mode: 'pre_order', status: 'draft', lines: [{ boxId: box.boxId, overridePrice: 40 }] }) });
      expect(draft.status).toBe(201);
      const afterDraft = await settlement('מטעי הגליל');
      expect(afterDraft.soldAmount).toBeCloseTo(before.soldAmount);
      expect(afterDraft.owedAmount).toBeCloseTo(before.owedAmount);
      expect(afterDraft.balance).toBeCloseTo(before.balance);
      const draftRow = (await (await fetch(`${base}/sales?seasonId=1`)).json()).reduce((a: { id: number }, b: { id: number }) => (b.id > a.id ? b : a));
      expect((await fetch(`${base}/sales/${draftRow.id}/activate`, { method: 'PATCH' })).status).toBe(204);
      const sold = box.itemCount * 40;
      const active = await settlement('מטעי הגליל');
      expect(active.soldAmount - before.soldAmount).toBeCloseTo(sold);
      expect(active.owedAmount - before.owedAmount).toBeCloseTo(sold * 0.2);
    });

    it('קנייה רגילה יוצרת חוב רק על מה שהגיע, והמכירה אינה מחייבת שוב', async () => {
      const before = await settlement('משה כהן - מושב');
      const box = await receive(1, 1);
      const arrived = await settlement('משה כהן - מושב');
      expect(arrived.owedAmount - before.owedAmount).toBe(500);
      expect(arrived.balance - before.balance).toBe(500);
      expect(arrived.regularPurchaseAmount - before.regularPurchaseAmount).toBe(500);
      expect(arrived.consignmentOwedAmount).toBe(before.consignmentOwedAmount);
      expect((await sell(await newCustomer(), box.boxId, 'on_spot')).status).toBe(201);
      expect(await settlement('משה כהן - מושב')).toEqual(arrived);
    });

    it('editing planned quantity before receipt charges only actual goods', async () => {
      const before = await settlement('משה כהן - מושב');
      const input = { seasonId: 1, supplierId: 1, type: 'regular', status: 'active', lines: [{ productId: 1, boxCount: 10, itemsPerBox: 5, unitCost: 3 }] };
      const p = await (await createPurchase(input)).json();
      const updated = await (await fetch(`${base}/purchases/${p.id}`, { method: 'PATCH', headers: json, body: JSON.stringify({ ...input, expectedRevision: p.revision, lines: [{ ...input.lines[0], boxCount: 6 }] }) })).json();
      expect((await arrive(updated.id, updated.lines[0].id, 6)).status).toBe(201);
      const after = await settlement('משה כהן - מושב');
      expect(after.owedAmount - before.owedAmount).toBe(90);
      expect(after.balance - before.balance).toBe(90);
    });

    it('ביטול הזמנה מבטל גם את החוב לספק, ותשלום לספק מקטין את היתרה', async () => {
      const box = await receive(2, 4, 20);
      const before = await settlement('מטעי הגליל');
      expect((await sell(await newCustomer(), box.boxId, 'pre_order')).status).toBe(201);
      expect((await settlement('מטעי הגליל')).balance).toBeGreaterThan(before.balance);
      const order = (await (await fetch(`${base}/sales?seasonId=1`)).json()).reduce((a: { id: number }, b: { id: number }) => (b.id > a.id ? b : a));
      expect((await fetch(`${base}/sales/${order.id}`, { method: 'DELETE' })).status).toBe(204);
      expect(await settlement('מטעי הגליל')).toEqual(before);

      const supplierId = before.supplierId;
      const paid = await fetch(`${base}/payments/supplier`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, supplierId, amount: 100, paidAt: Date.parse('2026-11-12T00:00:00Z') }) });
      expect(paid.status).toBe(201);
      const afterPayment = await settlement('מטעי הגליל');
      expect(afterPayment.paidAmount - before.paidAmount).toBe(100);
      expect(afterPayment.balance - before.balance).toBeCloseTo(-100);
    });

    it('תשלום לספק לא קיים או בסכום לא תקין נדחה', async () => {
      const post = (body: unknown) => fetch(`${base}/payments/supplier`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, ...(body as object) }) });
      expect((await post({ supplierId: 999999, amount: 10, paidAt: Date.parse('2026-11-12T00:00:00Z') })).status).toBe(404);
      expect((await post({ supplierId: 1, amount: 0, paidAt: Date.parse('2026-11-12T00:00:00Z') })).status).toBe(400);
      expect((await post({ amount: 10, paidAt: Date.parse('2026-11-12T00:00:00Z') })).status).toBe(400);
    });
  });

  describe('מלאי לפי מוצר עם מלאי שמור', () => {
    const json = { 'content-type': 'application/json' };
    const availability = async () => (await fetch(`${base}/inventory/availability?seasonId=1`)).json();

    it('פיזי כולל שמור, תפוס רק מהזמנות שלא נאספו, זמין יורד אחרי הזמנה וחוזר אחרי ביטול או איסוף', async () => {
      const supplierId = 1;
      const productId = (await (await fetch(`${base}/products`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, supplierId, name: 'אתרוג זמינות', carryOver: false, grade: 'a', basePrice: 80 }) })).json()).id;
      await mkArrived(1, supplierId, 'regular', { unitCost: 40 }, { productId, boxCount: 3, itemsPerBox: 10 });
      const row = () => availability().then((rows: { productName: string }[]) => rows.find((r) => r.productName === 'אתרוג זמינות'));
      expect(await row()).toMatchObject({ productId, productName: 'אתרוג זמינות', supplierName: 'משה כהן - מושב', gradeLabel: 'א', physical: 30, reserved: 0, available: 30 });

      const customerId = (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'לקוח זמינות' }) })).json()).id;
      const box = (await (await fetch(`${base}/inventory?seasonId=1`)).json()).find((r: { productName: string }) => r.productName === 'אתרוג זמינות');
      const sale = await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, mode: 'pre_order', lines: [{ boxId: box.boxId }] }) });
      expect(sale.status).toBe(201);
      expect(await row()).toMatchObject({ productId, productName: 'אתרוג זמינות', supplierName: 'משה כהן - מושב', gradeLabel: 'א', physical: 30, reserved: 10, available: 20 });

      const order = (await (await fetch(`${base}/sales?seasonId=1`)).json()).reduce((a: { id: number }, b: { id: number }) => (b.id > a.id ? b : a));
      expect((await fetch(`${base}/sales/${order.id}`, { method: 'DELETE' })).status).toBe(204);
      expect(await row()).toMatchObject({ productId, productName: 'אתרוג זמינות', supplierName: 'משה כהן - מושב', gradeLabel: 'א', physical: 30, reserved: 0, available: 30 });

      await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, mode: 'pre_order', lines: [{ boxId: box.boxId }] }) });
      const order2 = (await (await fetch(`${base}/sales?seasonId=1`)).json()).reduce((a: { id: number }, b: { id: number }) => (b.id > a.id ? b : a));
      expect((await fetch(`${base}/sales/${order2.id}/pickup`, { method: 'PATCH' })).status).toBe(204);
      expect(await row()).toMatchObject({ productId, productName: 'אתרוג זמינות', supplierName: 'משה כהן - מושב', gradeLabel: 'א', physical: 20, reserved: 0, available: 20 });
    });

    it('שורת זמינות נושאת מוצר/ספק/דרגה/קטגוריה, מוצרים באותו שם מופרדים, ומוצר שמור במלואו שומר על הספק', async () => {
      const supplierB = (await (await fetch(`${base}/suppliers`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'ספק זמינות נוסף' }) })).json()).id;
      const mk = async (supplierId: number, grade: string, species: string | null, boxCount: number, itemsPerBox: number) => {
        const productId = (await (await fetch(`${base}/products`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, supplierId, name: 'תפוח זמינות', carryOver: false, grade, ...(species ? { species } : {}), basePrice: 50 }) })).json()).id;
        await mkArrived(1, supplierId, 'regular', { unitCost: 30 }, { productId, boxCount, itemsPerBox });
        return productId;
      };
      const pA = await mk(1, 'a', null, 2, 10);
      const pB = await mk(supplierB, 'b', 'הדר', 1, 5);
      const byId = async (id: number) => (await availability()).find((r: { productId?: number }) => r.productId === id);

      expect(await byId(pA)).toMatchObject({ productId: pA, productName: 'תפוח זמינות', supplierName: 'משה כהן - מושב', gradeLabel: 'א', physical: 20, reserved: 0, available: 20 });
      expect(await byId(pB)).toMatchObject({ productId: pB, productName: 'תפוח זמינות', supplierName: 'ספק זמינות נוסף', gradeLabel: 'ב', speciesLabel: 'הדר', physical: 5, reserved: 0, available: 5 });

      const customerId = (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'לקוח שמירה' }) })).json()).id;
      const boxB = (await (await fetch(`${base}/inventory?seasonId=1`)).json()).find((r: { productId?: number; supplierName?: string }) => r.productId === pB && r.supplierName === 'ספק זמינות נוסף');
      const sale = await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, mode: 'pre_order', lines: [{ boxId: boxB.boxId }] }) });
      expect(sale.status).toBe(201);
      expect(await byId(pB)).toMatchObject({ productId: pB, productName: 'תפוח זמינות', supplierName: 'ספק זמינות נוסף', gradeLabel: 'ב', speciesLabel: 'הדר', physical: 5, reserved: 5, available: 0 });
      expect(await byId(pA)).toMatchObject({ productId: pA, physical: 20, reserved: 0, available: 20 });
    });
  });

  describe('איחוד שורות עסקה ומוצרים בקבלה', () => {
    const json = { 'content-type': 'application/json' };

    it('אותו מוצר במחירים שונים באותה עסקה נדחה ב-400', async () => {
      const productId = (await (await fetch(`${base}/products`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, supplierId: 1, name: 'הדס כפילות', carryOver: false, grade: 'b', basePrice: 25 }) })).json()).id;
      await mkArrived(1, 1, 'regular', { unitCost: 10 }, { productId, boxCount: 2, itemsPerBox: 10 });
      const boxes = (await (await fetch(`${base}/inventory?seasonId=1`)).json()).filter((r: { productName: string }) => r.productName === 'הדס כפילות');
      const customerId = (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'לקוח כפילות מחיר' }) })).json()).id;
      const conflict = await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, mode: 'on_spot', lines: [{ boxId: boxes[0].boxId }, { boxId: boxes[1].boxId, overridePrice: 30 }] }) });
      expect(conflict.status).toBe(400);
      expect((await conflict.json()).message).toContain('אותו מוצר לא יכול להופיע במחירים שונים');
      const dupBox = await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, mode: 'on_spot', lines: [{ boxId: boxes[0].boxId }, { boxId: boxes[0].boxId }] }) });
      expect(dupBox.status).toBe(400);
    });

    it('מכירה של כמה קרטונים מאוחדת לשורה אחת עם מוצרים ממוזגים, וקבלה מציגה את המוצרים שלה', async () => {
      const supplierId = 1;
      const productId = (await (await fetch(`${base}/products`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, supplierId, name: 'הדס איחוד', carryOver: false, grade: 'b', basePrice: 25 }) })).json()).id;
      const { purchase, arriveRes } = await mkArrived(1, supplierId, 'regular', { unitCost: 10 }, { productId, boxCount: 2, itemsPerBox: 10 });
      expect(arriveRes.status).toBe(201);

      const rows = await listPurchases(1);
      const row = rows.find((p: { id: number }) => p.id === purchase.id);
      expect(row.lines[0]).toMatchObject({ productName: 'הדס איחוד', gradeLabel: 'ב', boxCount: 2, itemsPerBox: 10, arrivedBoxCount: 2, status: 'arrived' });

      const boxes = (await (await fetch(`${base}/inventory?seasonId=1`)).json()).filter((r: { productName: string }) => r.productName === 'הדס איחוד');
      const customerId = (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'לקוח איחוד' }) })).json()).id;
      const sale = await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, mode: 'on_spot', lines: [{ boxId: boxes[0].boxId }, { boxId: boxes[1].boxId }] }) });
      expect(sale.status).toBe(201);

      const groups = await (await fetch(`${base}/sales/groups?seasonId=1`)).json();
      const group = groups.find((g: { customerName: string }) => g.customerName === 'לקוח איחוד');
      expect(group.mode).toBe('on_spot');
      expect(group.quantity).toBe(20);
      expect(group.total).toBeCloseTo(10 * 25 * 2, 2);
      expect(group.items).toHaveLength(1);
      expect(group.items[0]).toMatchObject({ productName: 'הדס איחוד', gradeLabel: 'ב', quantity: 20, unitPrice: 25, lineTotal: 500 });
    });

  });

  describe('מחזור חיים של הזמנה - טיוטה, פעילה, בוצעה', () => {
    const json = { 'content-type': 'application/json' };
    const availability = async () => (await fetch(`${base}/inventory/availability?seasonId=1`)).json();
    const row = () => availability().then((rows: { productName: string }[]) => rows.find((r) => r.productName === 'לולב מחזור'));
    const sales = async () => (await fetch(`${base}/sales?seasonId=1`)).json();
    const lastOrder = async () => (await sales()).reduce((a: { id: number }, b: { id: number }) => (b.id > a.id ? b : a));

    it('טיוטה לא תופסת מלאי, לא נראית במכירות, ועוברת טיוטה → פעילה → בוצעה', async () => {
      const supplierId = 1;
      const productId = (await (await fetch(`${base}/products`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, supplierId, name: 'לולב מחזור', carryOver: false, grade: 'a', basePrice: 50 }) })).json()).id;
      await mkArrived(1, supplierId, 'regular', { unitCost: 20 }, { productId, boxCount: 2, itemsPerBox: 10 });
      expect(await row()).toMatchObject({ productId, productName: 'לולב מחזור', supplierName: 'משה כהן - מושב', gradeLabel: 'א', physical: 20, reserved: 0, available: 20 });
      const customerId = (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'לקוח מחזור' }) })).json()).id;
      const boxes = (await (await fetch(`${base}/inventory?seasonId=1`)).json()).filter((r: { productName: string }) => r.productName === 'לולב מחזור');

      const draft = await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, mode: 'pre_order', status: 'draft', lines: [{ boxId: boxes[0].boxId }] }) });
      expect(draft.status).toBe(201);
      expect(await row()).toMatchObject({ productId, productName: 'לולב מחזור', supplierName: 'משה כהן - מושב', gradeLabel: 'א', physical: 20, reserved: 0, available: 20 });
      const draftRow = (await sales()).find((s: { customerName: string }) => s.customerName === 'לקוח מחזור');
      expect(draftRow).toMatchObject({ mode: 'pre_order', status: 'draft' });
      const groups = await (await fetch(`${base}/sales/groups?seasonId=1`)).json();
      expect(groups.find((g: { customerName: string }) => g.customerName === 'לקוח מחזור')).toBeUndefined();

      expect((await fetch(`${base}/sales/${draftRow.id}/pickup`, { method: 'PATCH' })).status).toBe(400);

      const onSpot = await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, mode: 'on_spot', lines: [{ boxId: boxes[0].boxId }] }) });
      expect(onSpot.status).toBe(201);
      expect((await fetch(`${base}/sales/${draftRow.id}/activate`, { method: 'PATCH' })).status).toBe(400);

      const draft2 = await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, mode: 'pre_order', status: 'draft', lines: [{ boxId: boxes[1].boxId }] }) });
      expect(draft2.status).toBe(201);
      const draft2Row = await lastOrder();
      expect((await fetch(`${base}/sales/${draft2Row.id}/activate`, { method: 'PATCH' })).status).toBe(204);
      expect(await row()).toMatchObject({ productId, productName: 'לולב מחזור', supplierName: 'משה כהן - מושב', gradeLabel: 'א', physical: 10, reserved: 10, available: 0 });
      expect((await fetch(`${base}/sales/${draft2Row.id}/pickup`, { method: 'PATCH' })).status).toBe(204);
      expect(await row()).toBeUndefined();
    });

    it('ביטול טיוטה מצליח ומכירה רגילה דוחה שדה סטטוס', async () => {
      const boxes = (await (await fetch(`${base}/inventory?seasonId=1`)).json()).filter((r: { productName: string }) => r.productName === 'אתרוג זמינות');
      const customer = (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'לקוח ביטול טיוטה' }) })).json()).id;
      const draft = await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId: customer, mode: 'pre_order', status: 'draft', lines: [{ boxId: boxes[0].boxId }] }) });
      expect(draft.status).toBe(201);
      const draftRow = await lastOrder();
      expect((await fetch(`${base}/sales/${draftRow.id}`, { method: 'DELETE' })).status).toBe(204);
      const bad = await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId: customer, mode: 'on_spot', status: 'draft', lines: [{ boxId: boxes[0].boxId }] }) });
      expect(bad.status).toBe(400);
    });
  });
  describe('תשלומי עונה והתראות לשני הכיוונים', () => {
    it('תשלומים נספרים לפי שיוך עונה גם עם תאריך רחוק וצקים עתידיים; פירעון לא סופר פעמיים', async () => {
      const json = { 'content-type': 'application/json' };
      const season = await (await fetch(`${base}/seasons`, { method: 'POST', headers: json, body: JSON.stringify({ categoryId: 1, year: 2097, name: 'עונת תשלומים QA', startDate: Date.parse('2097-01-01T00:00:00Z'), endDate: Date.parse('2097-12-31T00:00:00Z') }) })).json();
      expect(season.id).toBeTruthy();
      const customerId = (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'לקוח תשלומי עונה' }) })).json()).id;
      const pay = async (supplier: boolean, amount: number, dueDate?: string) => {
        const dueAnchor = dueDate ? Date.parse(`${dueDate}T00:00:00Z`) : undefined;
        const res = await fetch(`${base}/payments${supplier ? '/supplier' : ''}`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: season.id, ...(supplier ? {supplierId:1} : {customerId}), method: dueDate ? 'check' : 'cash', amount, paidAt: Date.parse(dueDate === '2099-01-01' ? '2098-12-01T00:00:00Z' : '2000-01-01T00:00:00Z'), ...(dueAnchor ? { dueDate: dueAnchor } : {}) }) });
        expect(res.status).toBe(201); return res.json();
      };
      await pay(false, 12); const customerFuture = await pay(false, 34, '2099-01-01');
      await pay(true, 56); await pay(true, 78, '2099-01-01');
      const supplierDue = await pay(true, 9, '2000-01-02');
      const summary = async () => (await fetch(`${base}/summary?seasonId=${season.id}`)).json();
      expect(await summary()).toMatchObject({ paymentsReceived:46, paymentsDelivered:143, revenue:0, profit:0 });
      const breakdown = await (await fetch(`${base}/summary/breakdown?seasonId=${season.id}`)).json();
      expect(breakdown.payments).toHaveLength(5);
      expect(breakdown.payments.every((p: {seasonId:number})=>p.seasonId===season.id)).toBe(true);
      const alerts = await (await fetch(`${base}/payments/due-checks`)).json();
      expect(alerts.find((p: {id:number})=>p.id===supplierDue.id)).toMatchObject({ direction:'to_supplier', partyName:'משה כהן - מושב', amount:9 });
      expect((await fetch(`${base}/payments/${supplierDue.id}/redeem`, {method:'PATCH'})).status).toBe(204);
      expect((await (await fetch(`${base}/payments/due-checks`)).json()).some((p: {id:number})=>p.id===supplierDue.id)).toBe(false);
      expect((await fetch(`${base}/payments/${customerFuture.id}/redeem`, {method:'PATCH'})).status).toBe(204);
      expect(await summary()).toMatchObject({ paymentsReceived:46, paymentsDelivered:143, revenue:0, profit:0 });
      expect(await (await fetch(`${base}/summary?seasonId=2`)).json()).toMatchObject({paymentsReceived:0,paymentsDelivered:0});
      const baseline = (await summary()).unassignedPayments;
      for (const supplier of [false,true]) {
        const legacyPayment = await pay(supplier, supplier ? 22 : 11, '2099-01-01');
        // Legacy null-season fixtures cannot be created by today's validated form.
        await app.get(DataSource).query('UPDATE payment SET "seasonId"=NULL WHERE id=$1', [legacyPayment.id]);
      }
      expect(await summary()).toMatchObject({paymentsReceived:46,paymentsDelivered:143,unassignedPayments:{receivedCount:baseline.receivedCount+1,receivedAmount:baseline.receivedAmount+11,deliveredCount:baseline.deliveredCount+1,deliveredAmount:baseline.deliveredAmount+22}});
      expect((await (await fetch(`${base}/summary/breakdown?seasonId=${season.id}`)).json()).payments).toHaveLength(5);

    });
  });

  describe('ביטול שומר היסטוריה ללא השפעה על מלאי, חוב ותשלומים', () => {
    it('שומר את כל השורות והמחירים גם אחרי ביטול הגעת הרכישה, ומשאיר תשלום קיים', async () => {
      const json = { 'content-type': 'application/json' };
      const productId = (await (await fetch(`${base}/products`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, supplierId: 1, name: 'היסטוריית ביטול', carryOver: false, basePrice: 50 }) })).json()).id;
      const { purchase } = await mkArrived(1, 1, 'regular', { unitCost: 20 }, { productId, boxCount: 2, itemsPerBox: 10 });
      const customerId = (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'לקוח היסטוריית ביטול' }) })).json()).id;
      const boxes = (await inventory(1)).filter((box: { productId: number }) => box.productId === productId);
      const sales = async () => (await (await fetch(`${base}/sales?seasonId=1`)).json()).filter((row: { customerName: string }) => row.customerName === 'לקוח היסטוריית ביטול');
      const account = async () => (await fetch(`${base}/customers/${customerId}/account?seasonId=1`)).json();
      expect((await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, mode: 'on_spot', lines: boxes.map((box: { boxId: number }) => ({ boxId: box.boxId })) }) })).status).toBe(201);
      expect((await fetch(`${base}/payments`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, method: 'cash', amount: 100, paidAt: Date.parse('2026-11-12T00:00:00Z') }) })).status).toBe(201);
      const before = await sales();
      expect(before).toHaveLength(2);
      expect(await account()).toMatchObject({ ordersTotal: 1000, paid: 100, balance: 900 });
      const payments = await (await fetch(`${base}/payments`)).json();
      const summaryBefore = await (await fetch(`${base}/summary?seasonId=1`)).json();
      expect((await fetch(`${base}/sales/${before[0].id}/group`, { method: 'DELETE' })).status).toBe(204);
      const cancelled = await sales();
      expect(cancelled).toHaveLength(2);
      for (const row of before) {
        expect(cancelled.find((c: { id: number }) => c.id === row.id)).toMatchObject({ ...row, status: 'cancelled' });
      }
      expect(typeof cancelled[0].cancelledAt).toBe('number');
      expect(Date.now() - cancelled[0].cancelledAt).toBeLessThan(60000);
      expect(await account()).toMatchObject({ ordersTotal: 0, paid: 100, balance: -100 });
      expect((await inventory(1)).filter((box: { productId: number }) => box.productId === productId)).toHaveLength(2);
      expect(await (await fetch(`${base}/payments`)).json()).toEqual(payments);
      const summaryAfter = await (await fetch(`${base}/summary?seasonId=1`)).json();
      expect(summaryBefore.revenue - summaryAfter.revenue).toBe(1000);
      const groups = await (await fetch(`${base}/sales/groups?seasonId=1`)).json();
      expect(groups.some((g: { groupId: string }) => g.groupId === before[0].groupId)).toBe(false);
      expect((await fetch(`${base}/sales/${before[0].id}/group/activate`, { method: 'PATCH' })).status).toBe(404);
      expect((await fetch(`${base}/sales/${before[0].id}/group`, { method: 'DELETE' })).status).toBe(404);
      expect((await sales()).length).toBe(2);
      expect((await fetch(`${base}/purchases/${purchase.id}/lines/${purchase.lines[0].id}/undo-arrival`, { method: 'POST' })).status).toBe(204);
      expect((await inventory(1)).filter((box: { productId: number }) => box.productId === productId)).toHaveLength(0);
      expect(await sales()).toEqual(cancelled);
      const otherTenant = await realFetch(`${base}/sales?seasonId=1`, { headers: { cookie: `sid=${signSession(99999)}` } });
      expect(await otherTenant.json()).toEqual([]);
      const history = await app.get(DataSource).query('SELECT * FROM cancelled_order WHERE "userId"=$1 AND "transactionId"=$2', [1, before[0].groupId]);
      expect(history).toHaveLength(1);
      expect(history[0].originalRecords.map((r: { boxId: number }) => r.boxId).sort()).toEqual(boxes.map((b: { boxId: number }) => b.boxId).sort());
    });
  });

  describe('תיקון טעויות כספיות - ביטול מכירה שסומנה בוצעה', () => {
    const json = { 'content-type': 'application/json' };
    const productsStock = async (name: string) => (await inventory(1)).filter((r: { productName: string }) => r.productName === name);

    it('ביטול מכירה שבוצעה מחזיר מלאי, ורק אז אפשר לבטל הגעה; הזמנה שנאספה לא מתבטלת', async () => {
      const productId = (await (await fetch(`${base}/products`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, supplierId: 1, name: 'תיקון כספי', carryOver: false, grade: 'a', basePrice: 50 }) })).json()).id;
      const { purchase, arriveRes } = await mkArrived(1, 1, 'regular', { unitCost: 20 }, { productId, boxCount: 2, itemsPerBox: 10 });
      expect(arriveRes.status).toBe(201);
      const lineId = purchase.lines[0].id;
      const customerId = (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'לקוח תיקון' }) })).json()).id;
      const boxes = await productsStock('תיקון כספי');
      expect(boxes).toHaveLength(2);

      expect((await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, mode: 'on_spot', lines: [{ boxId: boxes[0].boxId }] }) })).status).toBe(201);
      expect(await productsStock('תיקון כספי')).toHaveLength(1);

      const blocked = await fetch(`${base}/purchases/${purchase.id}/lines/${lineId}/undo-arrival`, { method: 'POST' });
      expect(blocked.status).toBe(400);

      const sale = (await (await fetch(`${base}/sales?seasonId=1`)).json()).reduce((a: { id: number }, b: { id: number }) => (b.id > a.id ? b : a));
      expect((await fetch(`${base}/sales/${sale.id}/group`, { method: 'DELETE' })).status).toBe(204);
      expect(await productsStock('תיקון כספי')).toHaveLength(2);

      const undone = await fetch(`${base}/purchases/${purchase.id}/lines/${lineId}/undo-arrival`, { method: 'POST' });
      expect(undone.status).toBe(204);
      expect(await productsStock('תיקון כספי')).toHaveLength(0);
    });

    it('הזמנה מראש שנאספה אי אפשר לבטל', async () => {
      const productId = (await (await fetch(`${base}/products`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, supplierId: 1, name: 'תיקון נאסף', carryOver: false, grade: 'a', basePrice: 50 }) })).json()).id;
      await mkArrived(1, 1, 'regular', { unitCost: 20 }, { productId, boxCount: 1, itemsPerBox: 10 });
      const customerId = (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'לקוח נאסף' }) })).json()).id;
      const boxes = await productsStock('תיקון נאסף');
      await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, mode: 'pre_order', lines: [{ boxId: boxes[0].boxId }] }) });
      const sale = (await (await fetch(`${base}/sales?seasonId=1`)).json()).reduce((a: { id: number }, b: { id: number }) => (b.id > a.id ? b : a));
      expect((await fetch(`${base}/sales/${sale.id}/group/pickup`, { method: 'PATCH' })).status).toBe(204);
      expect((await fetch(`${base}/sales/${sale.id}/group`, { method: 'DELETE' })).status).toBe(400);
    });

    it('חשבון לקוח: כל העונות, שולם, ושווי הזמנות העונה לפי ממתין למסירה ונמסר', async () => {
      const productId = (await (await fetch(`${base}/products`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, supplierId: 1, name: 'חשבון לקוח', carryOver: false, grade: 'a', basePrice: 50 }) })).json()).id;
      await mkArrived(1, 1, 'regular', { unitCost: 20 }, { productId, boxCount: 2, itemsPerBox: 10 });
      const customerId = (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'לקוח חשבון' }) })).json()).id;
      const boxes = await productsStock('חשבון לקוח');
      expect(boxes).toHaveLength(2);
      const latestRow = async () => (await (await fetch(`${base}/sales?seasonId=1`)).json()).reduce((a: { id: number }, b: { id: number }) => (b.id > a.id ? b : a));
      const account = async () => (await fetch(`${base}/customers/${customerId}/account?seasonId=1`)).json();

      expect((await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, mode: 'pre_order', lines: [{ boxId: boxes[0].boxId }] }) })).status).toBe(201);
      const preOrder = await latestRow();
      expect((await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, mode: 'on_spot', lines: [{ boxId: boxes[1].boxId }] }) })).status).toBe(201);
      expect((await fetch(`${base}/payments`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, method: 'cash', amount: 100, paidAt: Date.parse('2026-11-12T00:00:00Z') }) })).status).toBe(201);

      const before = await account();
      expect(before.season.waitingDeliveryTotal).toBeGreaterThan(0);
      expect(before.season.deliveredTotal).toBeGreaterThan(0);
      expect(before.season.total).toBeCloseTo(before.season.waitingDeliveryTotal + before.season.deliveredTotal, 2);
      expect(before.ordersTotal).toBeCloseTo(before.season.total, 2);
      expect(before.paid).toBe(100);
      expect(before.balance).toBeCloseTo(before.ordersTotal - 100, 2);
      const card = (await (await fetch(`${base}/customers`)).json()).find((c: { id: number }) => c.id === customerId);
      expect(card.balance).toBeCloseTo(before.balance, 2);

      expect((await fetch(`${base}/sales/${preOrder.id}/group/pickup`, { method: 'PATCH' })).status).toBe(204);
      const after = await account();
      expect(after.season.waitingDeliveryTotal).toBe(0);
      expect(after.season.deliveredTotal).toBeCloseTo(before.season.total, 2);
      expect(after.balance).toBeCloseTo(before.balance, 2);
      expect((await fetch(`${base}/customers/${customerId}/account?seasonId=99999`)).status).toBe(404);
    });
  });
});
