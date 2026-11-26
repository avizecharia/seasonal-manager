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
    const guard = new AuthMiddleware(mod.get(DataSource));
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


  describe('סוג לקוח ופירוט קונים ורכישות', () => {
    const json = { 'content-type': 'application/json' };

    it('סוג לקוח אופציונלי, נשמר, מתעדכן ונדחה אם לא ברשימה', async () => {
      const make = (body: unknown) => fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify(body) });
      const typed = await make({ name: 'בית כנסת הדרום', type: 'synagogue' });
      expect(typed.status).toBe(201);
      expect(await typed.json()).toMatchObject({ type: 'synagogue' });
      const untyped = await (await make({ name: 'לקוח בלי סוג' })).json();
      expect(untyped.type).toBeUndefined();
      expect((await make({ name: 'לקוח שגוי', type: 'alien' })).status).toBe(400);
      const patch = (id: number, body: unknown) => fetch(`${base}/customers/${id}`, { method: 'PATCH', headers: json, body: JSON.stringify(body) });
      expect(await (await patch(untyped.id, { type: 'retailer' })).json()).toMatchObject({ id: untyped.id, type: 'retailer' });
      expect((await patch(untyped.id, { type: 'x' })).status).toBe(400);
      expect((await patch(999999, { type: 'other' })).status).toBe(404);
    });

    it('מי קנה מוצר ומה קנה לקוח בעונה', async () => {
      const ds = app.get(DataSource);
      const customerId = (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'קונה לפירוט' }) })).json()).id as number;
      const [{ id: boxId, productId }] = await ds.query(`SELECT id, "productId" FROM box WHERE "seasonId" = 1 AND "userId" = 1 LIMIT 1`);
      await ds.query(`INSERT INTO sale ("userId", "seasonId", "customerId", "boxId", mode, quantity, "overridePrice", "pickedUp", "createdAt") VALUES (1, 1, ${customerId}, ${boxId}, 'on_spot', 4, 5, true, ${Date.parse('2026-09-25T00:00:00Z')})`);
      const buyers = await (await fetch(`${base}/products/${productId}/buyers?seasonId=1`)).json();
      const mine = buyers.buyers.find((b: { customerId: number }) => b.customerId === customerId);
      expect(mine).toMatchObject({ customerName: 'קונה לפירוט', boxes: 1, quantity: 4, amount: 20 });
      expect(buyers.totalAmount).toBeGreaterThanOrEqual(20);
      const purchases = await (await fetch(`${base}/customers/${customerId}/purchases?seasonId=1`)).json();
      expect(purchases).toMatchObject({ customerId, totalAmount: 20 });
      expect(purchases.sales).toHaveLength(1);
      expect(purchases.sales[0]).toMatchObject({ quantity: 4, unitPrice: 5, lineTotal: 20 });
      expect((await fetch(`${base}/products/999999/buyers?seasonId=1`)).status).toBe(404);
      expect((await fetch(`${base}/products/${productId}/buyers?seasonId=999999`)).status).toBe(404);
      expect((await fetch(`${base}/customers/${customerId}/purchases?seasonId=999999`)).status).toBe(404);
      expect((await fetch(`${base}/customers/999999/purchases?seasonId=1`)).status).toBe(404);
    });
  });

  describe('ריבוי משתמשים ובידוד', () => {
    const json = { 'content-type': 'application/json' };
    let cookieB = '';
    const asB = (path: string, init: RequestInit = {}) =>
      fetch(`${base}${path}`, { ...init, headers: { ...json, cookie: cookieB, ...(init.headers as Record<string, string>) } });
    const anon = (path: string, init: RequestInit = {}) =>
      fetch(`${base}${path}`, { ...init, headers: { ...json, cookie: '', ...(init.headers as Record<string, string>) } });
    const FORBIDDEN_TEXT = ['אתרוג', 'משה כהן', 'מטעי הגליל', 'מצה', 'לקוח יתרה'];

    it('בלי התחברות כל נתיב חוץ מכניסה מחזיר 401', async () => {
      for (const path of ['/seasons', '/customers', '/summary?seasonId=1', '/auth/me', '/categories']) expect((await anon(path)).status).toBe(401);
      expect((await anon('/seasons', { method: 'POST', body: '{}' })).status).toBe(401);
      // Signup is admin-only: an anonymous caller is rejected before validation.
      expect((await anon('/auth/signup', { method: 'POST', body: JSON.stringify({ email: 'b@test.local', password: '12345678' }) })).status).toBe(401);
    });

    it('הרשמה: רק מנהל יוצר משתמש, ולידציה ו-409 נשמרים, והמשתמש החדש מחליף סיסמה ומתחיל ריק', async () => {
      // User 1 is not an admin: forbidden even with a valid session.
      const asOne = (body: unknown) => fetch(`${base}/auth/signup`, { method: 'POST', headers: json, body: JSON.stringify(body) });
      expect((await asOne({ email: 'b@test.local', password: '12345678' })).status).toBe(403);
      await app.get(DataSource).query(`UPDATE app_user SET role = 'admin' WHERE id = 1`);
      expect((await asOne({ email: 'b@test.local', password: '123' })).status).toBe(400);
      expect((await asOne({ email: 'nope', password: '12345678' })).status).toBe(400);
      const ok = await asOne({ email: 'B@Test.local', password: '12345678' });
      expect(ok.status).toBe(201);
      // No cookie is set: the admin stays signed in as themselves.
      expect(ok.headers.get('set-cookie')).toBeNull();
      expect((await asOne({ email: 'b@test.local', password: '87654321' })).status).toBe(409);
      // The new user signs in with the temporary password and must replace it before anything else.
      const login = await anon('/auth/login', { method: 'POST', body: JSON.stringify({ email: 'b@test.local', password: '12345678' }) });
      expect(login.headers.get('set-cookie')).toMatch(/sid=.+HttpOnly.+SameSite=Lax/);
      cookieB = (login.headers.get('set-cookie') ?? '').split(';')[0];
      expect(await (await asB('/auth/me')).json()).toMatchObject({ email: 'b@test.local', mustChangePassword: true });
      expect((await asB('/seasons')).status).toBe(403);
      expect((await asB('/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword: '12345678', newPassword: '12345678' }) })).status).toBe(204);
      expect(await (await asB('/auth/me')).json()).toMatchObject({ email: 'b@test.local', mustChangePassword: false });
      for (const path of ['/seasons', '/customers', '/suppliers', '/categories', '/payments']) expect(await (await asB(path)).json()).toEqual([]);
    });

    it('כניסה: סיסמה שגויה 401, נכונה מחזירה עוגייה, ואחרי ניסיונות רבים החשבון ננעל', async () => {
      const login = (password: string) => anon('/auth/login', { method: 'POST', body: JSON.stringify({ email: 'b@test.local', password }) });
      expect((await login('wrong-password')).status).toBe(401);
      expect((await login('12345678')).headers.get('set-cookie')).toContain('sid=');
      for (let i = 0; i < 8; i += 1) await login('wrong-password');
      expect((await login('12345678')).status).toBe(429);
      await app.get(DataSource).query(`UPDATE app_user SET "failedAttempts" = 0, "lockedUntil" = NULL WHERE email = 'b@test.local'`);
    });

    it('עוגייה מזויפת או פגה לא מתקבלת', async () => {
      const [payload] = cookieB.replace('sid=', '').split('.');
      expect((await anon('/auth/me', { headers: { cookie: `sid=${payload}.forged` } })).status).toBe(401);
      expect((await anon('/auth/me', { headers: { cookie: `sid=${signSession(1, Date.now() - 20 * 24 * 3600 * 1000)}` } })).status).toBe(401);
    });

    it('משתמש ב לא רואה שום נתון של משתמש א בשום נתיב קריאה', async () => {
      const paths = [
        '/seasons', '/customers', '/suppliers', '/categories', '/payments', '/payments/due-checks', '/payments/settlements',
        '/products?seasonId=1', '/inventory?seasonId=1', '/sales?seasonId=1', '/expenses?seasonId=1', '/expenses/carry-over?seasonId=1',
        '/expenses/reminders?seasonId=1', '/purchases?seasonId=1', '/summary?seasonId=1', '/closing?seasonId=1', '/customers/1/last-season-report?seasonId=1', '/customers/1/purchases?seasonId=1', '/products/1/buyers?seasonId=1',
      ];
      for (const path of paths) {
        const res = await asB(path);
        const text = await res.text();
        for (const word of FORBIDDEN_TEXT) expect({ path, leaked: text.includes(word) }).toEqual({ path, leaked: false });
        if (res.status === 200) expect({ path, body: text.replace(/[\s"\[\]{}:,0-9a-zA-Z_.-]/g, '') }).toEqual({ path, body: '' });
      }
    });

    it('משתמש ב לא יכול לשנות או ליצור רשומות שמפנות לנתונים של משתמש א', async () => {
      const before = await (await fetch(`${base}/summary?seasonId=1`)).json();
      const inventoryBefore = await (await fetch(`${base}/inventory?seasonId=1`)).json();
      const attempts: [string, string, unknown][] = [
        ['PATCH', '/products/1', { carryOver: true }],
        ['PATCH', '/sales/1/pickup', {}],
        ['DELETE', '/sales/1', undefined],
        ['PATCH', '/payments/1/redeem', {}],
        ['POST', '/closing', { seasonId: 1, boxIds: [1, 2] }],
        ['POST', '/expenses', { seasonId: 1, description: 'הוצאה זרה', amount: 5, spentAt: Date.parse('2026-09-01T00:00:00Z') }],
        ['POST', '/sales', { seasonId: 1, customerId: 1, mode: 'on_spot', lines: [{ boxId: 1 }] }],
        ['POST', '/payments', { customerId: 1, method: 'cash', amount: 5, paidAt: Date.parse('2026-09-01T00:00:00Z') }],
        ['POST', '/payments/supplier', { supplierId: 1, amount: 5, paidAt: Date.parse('2026-09-01T00:00:00Z') }],
        ['POST', '/products', { seasonId: 1, supplierId: 1, name: 'מוצר זר', carryOver: false, basePrice: 3 }],
        ['POST', '/purchases', { seasonId: 1, supplierId: 1, type: 'regular', lines: [{ productId: 1, boxCount: 1, itemsPerBox: 1, unitCost: 1 }] }],
        ['POST', '/seasons', { categoryId: 1, year: 2031, startDate: Date.parse('2031-09-01T00:00:00Z'), endDate: Date.parse('2031-10-01T00:00:00Z') }],
      ];
      for (const [method, path, body] of attempts) {
        const res = await asB(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
        expect({ method, path, ok: res.status < 300 }).toEqual({ method, path, ok: false });
      }
      expect(await (await fetch(`${base}/summary?seasonId=1`)).json()).toEqual(before);
      expect(await (await fetch(`${base}/inventory?seasonId=1`)).json()).toEqual(inventoryBefore);
    });

    it('כל משתמש יוצר קטגוריה ועונה משלו, ואותו שם ושנה אצל שניים לא מתנגשים', async () => {
      const cat = await asB('/categories', { method: 'POST', body: JSON.stringify({ name: 'ארבעת המינים' }) });
      expect(cat.status).toBe(201);
      const categoryId = (await cat.json()).id;
      expect((await asB('/categories', { method: 'POST', body: JSON.stringify({ name: 'ארבעת המינים' }) })).status).toBe(409);
      const season = await asB('/seasons', { method: 'POST', body: JSON.stringify({ categoryId, year: 2026, startDate: Date.parse('2026-09-01T00:00:00Z'), endDate: Date.parse('2026-10-10T00:00:00Z') }) });
      expect(season.status).toBe(201);
      expect(await season.json()).toMatchObject({ name: 'ארבעת המינים 2026', active: true });
      expect((await asB('/seasons', { method: 'POST', body: JSON.stringify({ categoryId, year: 2026, startDate: Date.parse('2026-09-01T00:00:00Z'), endDate: Date.parse('2026-10-10T00:00:00Z') }) })).status).toBe(409);
      expect((await asB('/seasons', { method: 'POST', body: JSON.stringify({ categoryId, year: 2027, startDate: Date.parse('2027-10-01T00:00:00Z'), endDate: Date.parse('2027-09-01T00:00:00Z') }) })).status).toBe(400);
      expect((await (await asB('/seasons')).json()).length).toBe(1);
      expect((await (await fetch(`${base}/seasons`)).json()).length).toBe(2);
    });
  });

  describe('מחזור רכישות', () => {
    const json = { 'content-type': 'application/json' };
    const patch = (id: number, action: string) => fetch(`${base}/purchases/${id}/${action}`, { method: 'PATCH', headers: json });
    const lineOf = async (purchaseId: number) => {
      const list = await listPurchases(1);
      return list.find((r: { id: number }) => r.id === purchaseId).lines[0];
    };
    const notArriving = (purchaseId: number, lineId: number) =>
      fetch(`${base}/purchases/${purchaseId}/lines/${lineId}/not-arriving`, { method: 'POST', headers: json });

    it('טיוטה היא תוכנית בלבד: אין מלאי ואי אפשר לסמן הגעה עד ההפעלה, והגעה מלאה סוגרת את הרכישה', async () => {
      const before = (await inventory(1)).length;
      const res = await createPurchase({ seasonId: 1, supplierId: 1, type: 'regular', lines: [{ productId: 1, boxCount: 1, itemsPerBox: 5, unitCost: 10 }] });
      expect(res.status).toBe(201);
      const purchase = await res.json();
      expect(purchase).toMatchObject({ supplierId: 1, type: 'regular', status: 'draft' });
      expect(purchase.lines[0]).toMatchObject({ productId: 1, boxCount: 1, itemsPerBox: 5, unitCost: 10, status: 'pending' });
      expect((await inventory(1)).length).toBe(before);
      expect((await arrive(purchase.id, purchase.lines[0].id, 1)).status).toBe(400);
      expect((await patch(purchase.id, 'activate')).status).toBe(204);
      expect((await patch(purchase.id, 'activate')).status).toBe(400);
      expect((await arrive(purchase.id, purchase.lines[0].id, 1)).status).toBe(201);
      expect((await inventory(1)).length).toBe(before + 1);
      expect((await arrive(purchase.id, purchase.lines[0].id, 1)).status).toBe(400);
      const list = await listPurchases(1);
      const row = list.find((r: { id: number }) => r.id === purchase.id);
      expect(row).toMatchObject({ status: 'fulfilled', supplierName: 'משה כהן - מושב' });
      expect(row.activatedAt).toBeTruthy();
      expect(row.fulfilledAt).toBeTruthy();
      expect(row.lines[0].status).toBe('arrived');
    });

    it('partial entry is rejected: edit the saved quantity before receipt', async () => {
      const purchase = await (await createPurchase({ seasonId: 1, supplierId: 1, type: 'regular', status: 'active', lines: [{ productId: 1, boxCount: 10, itemsPerBox: 5, unitCost: 10 }] })).json();
      expect((await arrive(purchase.id, purchase.lines[0].id, 6)).status).toBe(400);
      expect(await lineOf(purchase.id)).toMatchObject({ arrivedBoxCount: 0, boxCount: 10, status: 'pending' });
    });
    it('legacy partial records can close the remainder without recreating stock', async () => {
      const purchase = await (await createPurchase({ seasonId: 1, supplierId: 1, type: 'regular', status: 'active', lines: [{ productId: 1, boxCount: 6, itemsPerBox: 5, unitCost: 10 }] })).json();
      expect((await arrive(purchase.id, purchase.lines[0].id, 6)).status).toBe(201);
      const ds = app.get(DataSource);
      await ds.query(`UPDATE purchase_line SET "boxCount"=10, status='pending' WHERE id=$1`, [purchase.lines[0].id]);
      await ds.query(`UPDATE purchase SET status='active' WHERE id=$1`, [purchase.id]);
      expect((await notArriving(purchase.id, purchase.lines[0].id)).status).toBe(204);
      expect(await lineOf(purchase.id)).toMatchObject({ status: 'arrived', arrivedBoxCount: 6, boxCount: 10 });
      expect((await lineOf(purchase.id)).remainderClosedAt).toBeTruthy();
    });
    it('undo whole arrival returns the line to pending without rewriting its quantity', async () => {
      const purchase = await (await createPurchase({ seasonId: 1, supplierId: 1, type: 'regular', status: 'active', lines: [{ productId: 1, boxCount: 10, itemsPerBox: 5, unitCost: 10 }] })).json();
      expect((await arrive(purchase.id, purchase.lines[0].id, 10)).status).toBe(201);
      expect((await fetch(`${base}/purchases/${purchase.id}/lines/${purchase.lines[0].id}/undo-arrival`, { method: 'POST', headers: jsonHeaders })).status).toBe(204);
      expect(await lineOf(purchase.id)).toMatchObject({ status: 'pending', arrivedBoxCount: 0, boxCount: 10, remainderClosedAt: null });
    });

    it('אי אפשר לסמן יותר קרטונים ממה שהוזמן', async () => {
      const res = await createPurchase({ seasonId: 1, supplierId: 1, type: 'regular', status: 'active', lines: [{ productId: 1, boxCount: 2, itemsPerBox: 5, unitCost: 10 }] });
      const purchase = await res.json();
      const res2 = await arrive(purchase.id, purchase.lines[0].id, 5);
      expect(res2.status).toBe(400);
      expect((await res2.json()).message).toContain('הוזמנו 2 קרטונים');
    });

    it('שורה שמסומנת שלא תגיע מסיימת את הרכישה יחד עם שורה שהגיעה', async () => {
      const res = await createPurchase({
        seasonId: 1, supplierId: 1, type: 'regular', status: 'active',
        lines: [{ productId: 1, boxCount: 1, itemsPerBox: 5, unitCost: 10 }, { productId: 2, boxCount: 2, itemsPerBox: 5, unitCost: 10 }],
      });
      const purchase = await res.json();
      expect((await arrive(purchase.id, purchase.lines[0].id, 1)).status).toBe(201);
      let list = await listPurchases(1);
      expect(list.find((r: { id: number }) => r.id === purchase.id).status).toBe('active');
      expect((await notArriving(purchase.id, purchase.lines[1].id)).status).toBe(204);
      list = await listPurchases(1);
      const row = list.find((r: { id: number }) => r.id === purchase.id);
      expect(row.status).toBe('fulfilled');
      expect(row.lines[1].status).toBe('not_arriving');
    });

    it('אותו מוצר בשתי שורות באותה רכישה נדחה ב-400', async () => {
      const dup = await createPurchase({
        seasonId: 1, supplierId: 1, type: 'regular',
        lines: [{ productId: 1, boxCount: 1, itemsPerBox: 5, unitCost: 10 }, { productId: 1, boxCount: 2, itemsPerBox: 5, unitCost: 10 }],
      });
      expect(dup.status).toBe(400);
    });

    it('אפשר להוסיף שורה לרכישה פעילה, כפילות נדחית, והסרת שורה אפשרית רק בטיוטה', async () => {
      const res = await createPurchase({ seasonId: 1, supplierId: 1, type: 'regular', status: 'active', lines: [{ productId: 1, boxCount: 1, itemsPerBox: 5, unitCost: 10 }] });
      const purchase = await res.json();
      const add = (line: unknown) => fetch(`${base}/purchases/${purchase.id}/lines`, { method: 'POST', headers: json, body: JSON.stringify(line) });
      expect((await add({ productId: 2, boxCount: 3, itemsPerBox: 5 })).status).toBe(400);
      expect((await add({ productId: 2, boxCount: 3, itemsPerBox: 5, unitCost: 7 })).status).toBe(201);
      const dup = await add({ productId: 2, boxCount: 1, itemsPerBox: 5, unitCost: 7 });
      expect(dup.status).toBe(400);
      expect((await dup.json()).message).toContain('המוצר כבר נמצא בשורה אחרת ברכישה');
      const line2 = (await listPurchases(1)).find((r: { id: number }) => r.id === purchase.id).lines[1];
      expect((await fetch(`${base}/purchases/${purchase.id}/lines/${line2.id}`, { method: 'DELETE', headers: json })).status).toBe(400);

      const draftRes = await createPurchase({ seasonId: 1, supplierId: 1, type: 'regular', lines: [{ productId: 1, boxCount: 1, itemsPerBox: 5, unitCost: 10 }, { productId: 2, boxCount: 1, itemsPerBox: 5, unitCost: 10 }] });
      const draft = await draftRes.json();
      expect((await fetch(`${base}/purchases/${draft.id}/lines/${draft.lines[1].id}`, { method: 'DELETE', headers: json })).status).toBe(204);
      expect((await listPurchases(1)).find((r: { id: number }) => r.id === draft.id).lines).toHaveLength(1);
    });

    it('שורה של רכישה אחרת נדחית ב-404', async () => {
      const a = await (await createPurchase({ seasonId: 1, supplierId: 1, type: 'regular', status: 'active', lines: [{ productId: 1, boxCount: 1, itemsPerBox: 5, unitCost: 10 }] })).json();
      const b = await (await createPurchase({ seasonId: 1, supplierId: 1, type: 'regular', status: 'active', lines: [{ productId: 2, boxCount: 1, itemsPerBox: 5, unitCost: 10 }] })).json();
      expect((await arrive(a.id, b.lines[0].id, 1)).status).toBe(404);
    });

    it('הפעלת רכישה בלי שורות אפשרית רק אם יש שורות - שורה חובה ביצירה', async () => {
      expect((await patch(999999, 'activate')).status).toBe(404);
    });

    it('קלט לא תקין ביצירת רכישה נדחה: אחוז חסר בקונסיגנציה, אחוז ברגילה, עונה או ספק לא קיימים', async () => {
      const line = [{ productId: 1, boxCount: 1, itemsPerBox: 5 }];
      const regularLine = [{ productId: 1, boxCount: 1, itemsPerBox: 5, unitCost: 10 }];
      expect((await createPurchase({ seasonId: 1, supplierId: 1, type: 'consignment', lines: line })).status).toBe(400);
      expect((await createPurchase({ seasonId: 1, supplierId: 1, type: 'regular', consignmentPercent: 30, lines: regularLine })).status).toBe(400);
      expect((await createPurchase({ seasonId: 1, supplierId: 1, type: 'regular', lines: line })).status).toBe(400);
      expect((await createPurchase({ seasonId: 999, supplierId: 1, type: 'regular', lines: regularLine })).status).toBe(404);
      expect((await createPurchase({ seasonId: 1, supplierId: 999, type: 'regular', lines: regularLine })).status).toBe(404);
    });

    it('רכישת קונסיגנציה עם עלות ליחידה נדחית, וקבלת קונסיגנציה סוגרת את הרכישה', async () => {
      const line = [{ productId: 3, boxCount: 1, itemsPerBox: 5 }];
      expect((await createPurchase({ seasonId: 1, supplierId: 2, type: 'consignment', consignmentPercent: 25, lines: [{ ...line[0], unitCost: 10 }] })).status).toBe(400);
      const res = await createPurchase({ seasonId: 1, supplierId: 2, type: 'consignment', consignmentPercent: 25, lines: line });
      const purchase = await res.json();
      await patch(purchase.id, 'activate');
      expect((await arrive(purchase.id, purchase.lines[0].id, 1)).status).toBe(201);
      const list = await listPurchases(1);
      expect(list.find((r: { id: number }) => r.id === purchase.id).status).toBe('fulfilled');
    });
  });

  describe('סגירת עונה', () => {
    const json = { 'content-type': 'application/json' };
    const proposal = async () => {
      const raw = await (await fetch(`${base}/closing?seasonId=2`)).json();
      return { ...raw, items: raw.items.filter((i: { goodsType: string }) => i.goodsType === 'regular') };
    };
    const approve = (boxIds: number[]) => fetch(`${base}/closing`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 2, boxIds }) });
    const setCarryOver = (id: number, carryOver: boolean) => fetch(`${base}/products/${id}`, { method: 'PATCH', headers: json, body: JSON.stringify({ carryOver }) });

    it('עריכת מוצר מחליפה עובר/לא עובר ודוחה ערך לא תקין ומוצר לא קיים', async () => {
      const productId = (await (await fetch(`${base}/products?seasonId=2`)).json())[0].id;
      const updated = await setCarryOver(productId, true);
      expect(updated.status).toBe(200);
      expect((await updated.json()).carryOver).toBe(true);
      expect((await fetch(`${base}/products/${productId}`, { method: 'PATCH', headers: json, body: JSON.stringify({ carryOver: 'x' }) })).status).toBe(400);
      expect((await setCarryOver(999999, true)).status).toBe(404);
      await setCarryOver(productId, false);
    });

    it('ההצעה מסווגת לפי "עובר לעונה הבא", וסגירה מבצעת רק קרטונים שאושרו: מוצר שעובר נשמר לעונה הבאה, מוצר שלא עובר נרשם כהפסד ויוצא מהמלאי', async () => {
      const products = await (await fetch(`${base}/products?seasonId=2`)).json();
      const dryProduct = products.find((p: { name: string }) => p.name === 'מצה שמורה');
      const wetProduct = products.find((p: { name: string }) => p.name === 'מצה מכונה');
      await setCarryOver(dryProduct.id, true);
      await setCarryOver(wetProduct.id, false);
      const before = await proposal();
      expect(before.nextSeasonExists).toBe(false);
      const dryBox = before.items.find((i: { productName: string }) => i.productName === 'מצה שמורה');
      const wetBox = before.items.find((i: { productName: string }) => i.productName === 'מצה מכונה');
      expect(dryBox.action).toBe('keep');
      expect(wetBox).toMatchObject({ action: 'spoil', lossAmount: wetBox.itemCount * 12 });

      expect((await approve([999999])).status).toBe(400);
      expect((await approve([])).status).toBe(400);

      const kept = await approve([dryBox.boxId]);
      expect(kept.status).toBe(201);
      expect(await kept.json()).toMatchObject({ kept: 1, spoiled: 0, discarded: 0, nextSeasonName: 'מצות 2027' });
      const after = await proposal();
      expect(after.items.map((i: { boxId: number }) => i.boxId)).toEqual([wetBox.boxId]);
      const seasons = await (await fetch(`${base}/seasons`)).json();
      const next = seasons.find((x: { name: string }) => x.name === 'מצות 2027');
      expect(next).toBeTruthy();
      const nextInventory = await (await fetch(`${base}/inventory?seasonId=${next.id}`)).json();
      expect(nextInventory.map((r: { boxId: number }) => r.boxId)).toEqual([dryBox.boxId]);

      const spoiled = await approve([wetBox.boxId]);
      expect(await spoiled.json()).toMatchObject({ kept: 0, spoiled: 1, spoilageLoss: wetBox.itemCount * 12 });
      expect((await proposal()).items).toEqual([]);
      const summary = await (await fetch(`${base}/summary?seasonId=2`)).json();
      expect(summary.spoilageLoss).toBe(wetBox.itemCount * 12);
      expect((await (await fetch(`${base}/inventory?seasonId=2`)).json()).map((r: { boxId: number }) => r.boxId)).not.toContain(wetBox.boxId);
      const customerId = (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'לקוח סגירה' }) })).json()).id;
      const sale = await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 2, customerId, mode: 'on_spot', lines: [{ boxId: wetBox.boxId }] }) });
      expect(sale.status).toBe(400);
      expect((await approve([wetBox.boxId])).status).toBe(400);
      await app.get(DataSource).query('UPDATE box SET "seasonId" = 2 WHERE "seasonId" = $1', [next.id]);
      await app.get(DataSource).query('DELETE FROM season WHERE id = $1', [next.id]);
    });

    it('קונסיגנציה שלא נמכרה נזרקת בלי הפסד, ועונה לא קיימת מחזירה 404', async () => {
      const before = await (await fetch(`${base}/closing?seasonId=1`)).json();
      const consignment = before.items.filter((i: { goodsType: string }) => i.goodsType === 'consignment');
      expect(consignment.length).toBeGreaterThan(0);
      expect(consignment.every((i: { action: string; lossAmount: number }) => i.action === 'discard' && i.lossAmount === 0)).toBe(true);
      expect((await fetch(`${base}/closing?seasonId=999999`)).status).toBe(404);
    });
  });

  describe('דו"ח לקוח לעונה שעברה', () => {
    const json = { 'content-type': 'application/json' };
    const report = (customerId: number, seasonId: number) => fetch(`${base}/customers/${customerId}/last-season-report?seasonId=${seasonId}`);

    it('מחזיר את מכירות העונה של השנה הקודמת באותה קטגוריה, ולא את העונה הנוכחית', async () => {
      const customerId = (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'לקוח דו"ח' }) })).json()).id as number;
      const ds = app.get(DataSource);
      await ds.query(`INSERT INTO season ("userId", "categoryId", year, name, "startDate", "endDate", active) SELECT 1, "categoryId", year - 1, 'ארבעת המינים 2025', ${Date.parse('2025-09-01T00:00:00Z')}, ${Date.parse('2025-10-10T00:00:00Z')}, false FROM season WHERE id = 1`);
      const [{ id: lastSeasonId }] = await ds.query(`SELECT id FROM season WHERE name = 'ארבעת המינים 2025'`);
      const [{ id: boxId }] = await ds.query(`INSERT INTO box ("userId", "seasonId", "productId", "goodsReceiptId", "itemCount") SELECT 1, ${lastSeasonId}, "productId", "goodsReceiptId", 10 FROM box WHERE "seasonId" = 1 LIMIT 1 RETURNING id`);
      await ds.query(`INSERT INTO sale ("userId", "seasonId", "customerId", "boxId", mode, quantity, "overridePrice", "pickedUp", "createdAt") VALUES (1, ${lastSeasonId}, ${customerId}, ${boxId}, 'on_spot', 10, 7, true, ${Date.parse('2025-09-20T00:00:00Z')})`);

      const res = await report(customerId, 1);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data).toMatchObject({ customerId, customerName: 'לקוח דו"ח', seasonName: 'ארבעת המינים 2025', totalAmount: 70 });
      expect(data.sales).toHaveLength(1);
      expect(data.currentBalance).toBe(70);
    });

    it('בלי עונה קודמת מחזיר דו"ח ריק, ולקוח או מזהה לא תקינים נדחים', async () => {
      const customerId = (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'לקוח חדש' }) })).json()).id as number;
      expect(await (await report(customerId, 2)).json()).toMatchObject({ sales: [], totalAmount: 0 });
      expect((await report(999999, 1)).status).toBe(404);
      expect((await fetch(`${base}/customers/x/last-season-report?seasonId=1`)).status).toBe(400);
    });
  });

  describe('הוצאות לעונה והעברה לעונה חדשה', () => {
    const json = { 'content-type': 'application/json' };
    const postJson = (path: string, body: unknown) => fetch(`${base}${path}`, { method: 'POST', headers: json, body: JSON.stringify(body) });
    const ds = () => app.get(DataSource);

    it('רושם הוצאה בעונה, ודוחה תיאור קצר, סכום לא חיובי, תאריך שגוי ועונה לא קיימת', async () => {
      const ok = { seasonId: 1, description: 'שכירות אולם', amount: 500, spentAt: Date.parse('2026-09-05T00:00:00Z') };
      const created = await postJson('/expenses', ok);
      expect(created.status).toBe(201);
      expect(await created.json()).toMatchObject({ seasonId: 1, description: 'שכירות אולם', amount: 500 });
      expect((await postJson('/expenses', { ...ok, description: 'א' })).status).toBe(400);
      expect((await postJson('/expenses', { ...ok, amount: 0 })).status).toBe(400);
      expect((await postJson('/expenses', { ...ok, spentAt: '2026-13-01' })).status).toBe(400);
      expect((await postJson('/expenses', { ...ok, seasonId: 999 })).status).toBe(404);
      expect((await (await fetch(`${base}/expenses?seasonId=1`)).json()).length).toBeGreaterThan(0);
    });

    it('העברה לעונה חדשה: מציע הוצאות מהעונה הקודמת, מעביר רק מה שאושר, בתאריך שנה קדימה, ולא מציע שוב', async () => {
      await ds().query(`INSERT INTO season ("userId", "categoryId", year, name, "startDate", "endDate", active) VALUES (1, 2, 2025, 'מצות 2025', ${Date.parse('2025-02-15T00:00:00Z')}, ${Date.parse('2025-04-05T00:00:00Z')}, false)`);
      const [{ id: oldId }] = await ds().query(`SELECT id FROM season WHERE name = 'מצות 2025'`);
      const car = await (await postJson('/expenses', { seasonId: oldId, description: 'השכרת רכב', amount: 1200, spentAt: Date.parse('2025-03-20T00:00:00Z') })).json();
      const hall = await (await postJson('/expenses', { seasonId: oldId, description: 'פרסום', amount: 300, spentAt: Date.parse('2025-03-01T00:00:00Z') })).json();

      const proposal = await (await fetch(`${base}/expenses/carry-over?seasonId=2`)).json();
      expect(proposal.fromSeasonName).toBe('מצות 2025');
      expect(proposal.items.map((i: { sourceId: number }) => i.sourceId).sort()).toEqual([car.id, hall.id].sort());
      expect(proposal.items.find((i: { sourceId: number }) => i.sourceId === car.id).proposedDate).toBe(Date.parse('2026-03-20T00:00:00Z'));
      expect((await (await fetch(`${base}/expenses?seasonId=2`)).json()).filter((e: { kind?: string }) => e.kind !== 'goods')).toEqual([]);

      const approved = await postJson('/expenses/carry-over', { seasonId: 2, sourceIds: [car.id] });
      expect(approved.status).toBe(201);
      expect(await approved.json()).toMatchObject([{ seasonId: 2, description: 'השכרת רכב', amount: 1200, spentAt: Date.parse('2026-03-20T00:00:00Z'), carriedFromId: car.id }]);
      const left = await (await fetch(`${base}/expenses/carry-over?seasonId=2`)).json();
      expect(left.items.map((i: { sourceId: number }) => i.sourceId)).toEqual([hall.id]);
      expect((await postJson('/expenses/carry-over', { seasonId: 2, sourceIds: [car.id] })).status).toBe(400);
      expect((await postJson('/expenses/carry-over', { seasonId: 2, sourceIds: [] })).status).toBe(400);
    });

    it('בלי עונה קודמת אין הצעה ואין תזכורות', async () => {
      await ds().query(`INSERT INTO season ("userId", "categoryId", year, name, "startDate", "endDate", active) VALUES (1, 2, 2010, 'מצות 2010', ${Date.parse('2010-02-15T00:00:00Z')}, ${Date.parse('2010-04-05T00:00:00Z')}, false)`);
      const [{ id }] = await ds().query(`SELECT id FROM season WHERE name = 'מצות 2010'`);
      expect(await (await fetch(`${base}/expenses/carry-over?seasonId=${id}`)).json()).toEqual({ items: [] });
      expect(await (await fetch(`${base}/expenses/reminders?seasonId=${id}`)).json()).toEqual([]);
    });

    it('תזכורת להוצאה מהעונה הקודמת שתאריכה (בעוד שנה) בתוך שבועיים', async () => {
      await ds().query(`INSERT INTO season ("userId", "categoryId", year, name, "startDate", "endDate", active) VALUES (1, 2, 2027, 'מצות 2027', ${Date.parse('2027-02-15T00:00:00Z')}, ${Date.parse('2027-04-05T00:00:00Z')}, false)`);
      const [{ id: nextId }] = await ds().query(`SELECT id FROM season WHERE name = 'מצות 2027'`);
      const soonDay = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
      const lastYear = Date.parse(`${Number(soonDay.slice(0, 4)) - 1}${soonDay.slice(4)}T00:00:00Z`);
      const farDay = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
      const farLastYear = Date.parse(`${Number(farDay.slice(0, 4)) - 1}${farDay.slice(4)}T00:00:00Z`);
      const [{ id: prevId }] = await ds().query(`SELECT id FROM season WHERE name = 'מצות 2026'`);
      await postJson('/expenses', { seasonId: prevId, description: 'רכב שנתי', amount: 900, spentAt: lastYear });
      await postJson('/expenses', { seasonId: prevId, description: 'רחוק', amount: 50, spentAt: farLastYear });
      const reminders = await (await fetch(`${base}/expenses/reminders?seasonId=${nextId}`)).json();
      expect(reminders.map((r: { description: string }) => r.description)).toContain('רכב שנתי');
      expect(reminders.map((r: { description: string }) => r.description)).not.toContain('רחוק');
    });
  });
});

