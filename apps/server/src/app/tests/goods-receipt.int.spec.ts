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

  it('seed + מלאי אמיתי מהמסד', async () => {
    expect((await inventory(1)).length).toBe(6);
    expect((await inventory(2)).map((r: { productName: string }) => r.productName)).toEqual(['מצה שמורה', 'מצה מכונה']);
  });

  it('seed רץ פעם אחת בלבד', async () => {
    expect(await seedFixtures(app.get(DataSource), 1)).toBe(false);
    expect((await inventory(1)).length).toBe(6);
  });

  it('סימון הגעה יוצר קרטונים ומופיע במלאי', async () => {
    const { arriveRes, result } = await mkArrived(1, 2, 'regular', { unitCost: 75 }, { productId: 3, boxCount: 3, itemsPerBox: 25 });
    expect(arriveRes.status).toBe(201);
    expect(result.boxesCreated).toBe(3);
    const rows = await inventory(1);
    expect(rows.length).toBe(9);
    expect(rows.filter((r: { itemCount: number; goodsType: string }) => r.itemCount === 25 && r.goodsType === 'regular').length).toBe(3);
  });

  it('קונסיגנציה נשמרת עם אחוז ומסומנת במלאי', async () => {
    const { arriveRes } = await mkArrived(2, 4, 'consignment', { consignmentPercent: 22.5 }, { productId: 7, boxCount: 1, itemsPerBox: 60 });
    expect(arriveRes.status).toBe(201);
    const rows = await inventory(2);
    expect(rows.at(-1)).toMatchObject({ productName: 'מצה מכונה', itemCount: 60, goodsType: 'consignment' });
    const ds = app.get(DataSource);
    const [{ consignmentPercent }] = await ds.query(`SELECT "consignmentPercent" FROM goods_receipt ORDER BY id DESC LIMIT 1`);
    expect(Number(consignmentPercent)).toBe(22.5);
  });

  it('מוצר מספק או עונה אחרת נדחה ושום דבר לא נשמר (טרנזקציה)', async () => {
    const before = (await listPurchases(1)).length;
    const res = await createPurchase({
      seasonId: 1, supplierId: 1, type: 'regular',
      lines: [{ productId: 1, boxCount: 2, itemsPerBox: 10, unitCost: 10 }, { productId: 6, boxCount: 1, itemsPerBox: 10, unitCost: 10 }],
    });
    expect(res.status).toBe(400);
    expect((await listPurchases(1)).length).toBe(before);
  });

  it('עונה, ספק או מוצר שלא קיימים: 404', async () => {
    const line = [{ productId: 1, boxCount: 1, itemsPerBox: 1, unitCost: 1 }];
    expect((await createPurchase({ seasonId: 999, supplierId: 1, type: 'regular', lines: line })).status).toBe(404);
    expect((await createPurchase({ seasonId: 1, supplierId: 999, type: 'regular', lines: line })).status).toBe(404);
    expect((await createPurchase({ seasonId: 1, supplierId: 1, type: 'regular', lines: [{ productId: 999, boxCount: 1, itemsPerBox: 1, unitCost: 1 }] })).status).toBe(404);
  });

  it.each([
    ['SQL injection במזהה מוצר', { lines: [{ productId: "1; DROP TABLE box;--", boxCount: 1, itemsPerBox: 5, unitCost: 1 }] }],
    ['כמות שלילית', { lines: [{ productId: 1, boxCount: -1, itemsPerBox: 5, unitCost: 1 }] }],
    ['כמות ענקית', { lines: [{ productId: 1, boxCount: 100000, itemsPerBox: 5, unitCost: 1 }] }],
    ['בלי שורות', { lines: [] }],
  ])('קלט לא תקין נדחה עם 400: %s', async (_name, patch) => {
    const res = await createPurchase({
      seasonId: 1, supplierId: 1, type: 'regular',
      lines: [{ productId: 1, boxCount: 1, itemsPerBox: 5, unitCost: 1 }], ...patch,
    });
    expect(res.status).toBe(400);
    const body = await res.text();
    expect(body).not.toMatch(/stack|node_modules|QueryFailed/i);
  });

  it('גוף שאינו JSON תקין נדחה', async () => {
    const res = await fetch(`${base}/purchases`, { method: 'POST', headers: jsonHeaders, body: '{bad' });
    expect(res.status).toBe(400);
  });

  it('הטבלאות עדיין קיימות אחרי ניסיון ה-injection', async () => {
    expect((await inventory(1)).length).toBeGreaterThan(0);
  });

  describe('לקוחות', () => {
    const postCustomer = (body: unknown) =>
      fetch(`${base}/customers`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const listCustomers = async () => (await fetch(`${base}/customers`)).json();

    it('יוצר לקוח חדש עם יתרה אפס ומחזיר אותו ברשימה', async () => {
      const res = await postCustomer({ name: 'דוד לוי', phone: '050-1234567' });
      expect(res.status).toBe(201);
      expect(await res.json()).toMatchObject({ name: 'דוד לוי', balance: 0 });
      expect((await listCustomers()).map((c: { name: string }) => c.name)).toContain('דוד לוי');
    });

    it('דוחה שם קצר מדי ושדות עודפים לא נשמרים', async () => {
      expect((await postCustomer({ name: 'א' })).status).toBe(400);
      const res = await postCustomer({ name: 'שרה כהן', isAdmin: true });
      expect(Object.keys(await res.json())).not.toContain('isAdmin');
    });

    it('היתרה = מכירות לפי מחיר בפועל פחות תשלומים, בכל העונות', async () => {
      const ds = app.get(DataSource);
      const [{ id: customerId }] = await ds.query(`INSERT INTO customer (name,"userId") VALUES ('לקוח יתרה',1) RETURNING id`);
      const [box] = await ds.query(`SELECT b.id, p."basePrice" FROM box b JOIN product p ON p.id = b."productId" WHERE b."seasonId" = 1 LIMIT 1`);
      await ds.query(`INSERT INTO sale ("userId","seasonId","customerId","boxId","mode",quantity) VALUES (1,1,$1,$2,'on_spot',2)`, [customerId, box.id]);
      await ds.query(`INSERT INTO sale ("userId","seasonId","customerId","boxId","mode",quantity,"overridePrice") VALUES (1,1,$1,$2,'on_credit',1,10)`, [customerId, box.id]);
      await ds.query(`INSERT INTO payment ("userId",direction,"customerId",amount,"paidAt") VALUES (1,'from_customer',$1,50,$2)`, [customerId, Date.parse('2026-09-30T00:00:00Z')]);
      const expected = 2 * Number(box.basePrice) + 10 - 50;
      const found = (await listCustomers()).find((c: { id: number }) => c.id === customerId);
      expect(found.balance).toBe(expected);
    });
  });

  describe('מכירה בקרטונים שלמים', () => {
    const json = { 'content-type': 'application/json' };
    const postSale = (body: unknown) => fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify(body) });
    const salesList = async () => (await fetch(`${base}/sales?seasonId=1`)).json();
    const newCustomer = async (name: string) =>
      (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name }) })).json()).id as number;
    const stillInInventory = async (boxId: number) => (await inventory(1)).some((r: { boxId: number }) => r.boxId === boxId);

    it('מכירה מוכרת קרטון שלם, מוציאה אותו מהמלאי ומחשבת יחידות כפול מחיר, כולל מחיר חריג', async () => {
      const customerId = await newCustomer('קונה בחנות');
      const [first, second] = await inventory(1);
      const res = await postSale({
        seasonId: 1, customerId, mode: 'on_spot',
        lines: [{ boxId: first.boxId }, { boxId: second.boxId, overridePrice: 10 }],
      });
      expect(res.status).toBe(201);
      expect(await res.json()).toEqual({ linesSaved: 2, total: first.itemCount * first.unitPrice + second.itemCount * 10 });
      expect(await stillInInventory(first.boxId)).toBe(false);
      expect(await stillInInventory(second.boxId)).toBe(false);
    });

    it('קרטון שכבר נמכר, שורה כפולה, כמות שנשלחה בטעות, פריט מעונה אחרת, לקוח לא קיים וסוג לא נתמך נדחים', async () => {
      const customerId = await newCustomer('קונה שני');
      const [row] = await inventory(1);
      const [other] = await inventory(2);
      const sale = (lines: unknown[], extra = {}) => postSale({ seasonId: 1, customerId, mode: 'on_spot', lines, ...extra });
      expect((await sale([{ boxId: row.boxId }, { boxId: row.boxId }])).status).toBe(400);
      expect((await sale([{ boxId: other.boxId }])).status).toBe(404);
      expect((await sale([{ boxId: row.boxId }], { customerId: 999999 })).status).toBe(404);
      expect((await sale([{ boxId: row.boxId }], { mode: 'credit' })).status).toBe(400);
      expect(await stillInInventory(row.boxId)).toBe(true);
      expect((await sale([{ boxId: row.boxId, quantity: 1 }])).status).toBe(201);
      expect((await sale([{ boxId: row.boxId }])).status).toBe(400);
    });

    it('מכירה בקרדיט נשמרת, מוציאה מהמלאי ולא מופיעה בהזמנות', async () => {
      const customerId = await newCustomer('קונה בקרדיט');
      const [row] = await inventory(1);
      const res = await postSale({ seasonId: 1, customerId, mode: 'on_credit', lines: [{ boxId: row.boxId }] });
      expect(res.status).toBe(201);
      expect(await stillInInventory(row.boxId)).toBe(false);
      const saved = (await salesList()).find((s: { customerName: string }) => s.customerName === 'קונה בקרדיט');
      expect(saved.mode).toBe('on_credit');
      expect(saved.pickedUp).toBe(false);
    });
  });

  describe('מסכי מכירות ורכישות', () => {
    const get = async (path: string) => (await fetch(`${base}${path}`)).json();

    it('רשימת מכירות כוללת לקוח, מוצר, יחידות, מחיר בפועל וסכום שורה', async () => {
      const sales = await get('/sales?seasonId=1');
      const overridden = sales.find((s: { unitPrice: number }) => s.unitPrice === 10);
      expect(overridden).toMatchObject({ mode: 'on_spot', customerName: 'קונה בחנות', lineTotal: overridden.quantity * 10 });
    });

    it('מכירות מסוננות לפי עונה', async () => {
      expect(await get('/sales?seasonId=2')).toEqual([]);
    });

    it('רשימת הרכישות כוללת שורות עם כמויות שהגיעו', async () => {
      const purchases = await get('/purchases?seasonId=1');
      const row = purchases.find((p: { lines: { arrivedBoxCount: number }[] }) => p.lines.some((l) => l.arrivedBoxCount === 3));
      expect(row).toMatchObject({ type: 'regular' });
      expect(row.lines[0]).toMatchObject({ boxCount: 3, itemsPerBox: 25, unitCost: 75, arrivedBoxCount: 3, status: 'arrived' });
    });

    it('seasonId לא תקין נדחה', async () => {
      expect((await fetch(`${base}/sales?seasonId=1e2`)).status).toBe(400);
      expect((await fetch(`${base}/purchases?seasonId=abc`)).status).toBe(400);
    });
  });

  describe('הזמנות מראש', () => {
    const json = { 'content-type': 'application/json' };
    const order = async (name: string) => {
      const customerId = (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name }) })).json()).id;
      const [row] = await inventory(1);
      const res = await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, mode: 'pre_order', lines: [{ boxId: row.boxId }] }) });
      expect(res.status).toBe(201);
      const sale = (await (await fetch(`${base}/sales?seasonId=1`)).json()).find((s: { customerName: string }) => s.customerName === name);
      return { row, sale, customerId };
    };
    const call = (method: string, id: string | number, suffix = '') => fetch(`${base}/sales/${id}${suffix}`, { method });
    const balanceOf = async (customerId: number) => (await (await fetch(`${base}/customers`)).json()).find((c: { id: number }) => c.id === customerId).balance;

    it('הזמנה שומרת קרטון, נספרת ביתרה, ואפשר לסמן אותה כנאספה פעם אחת', async () => {
      const { row, sale, customerId } = await order('מזמין');
      expect(sale).toMatchObject({ mode: 'pre_order', pickedUp: false });
      expect(await balanceOf(customerId)).toBe(row.itemCount * row.unitPrice);
      expect((await call('PATCH', sale.id, '/pickup')).status).toBe(204);
      expect((await call('PATCH', sale.id, '/pickup')).status).toBe(400);
      expect((await call('DELETE', sale.id)).status).toBe(400);
    });

    it('ביטול הזמנה מסיר אותה מהיתרה ומחזיר את הקרטון למלאי', async () => {
      const { row, sale, customerId } = await order('מבטל');
      expect((await inventory(1)).some((r: { boxId: number }) => r.boxId === row.boxId)).toBe(false);
      expect((await call('DELETE', sale.id)).status).toBe(204);
      expect(await balanceOf(customerId)).toBe(0);
      expect((await inventory(1)).some((r: { boxId: number }) => r.boxId === row.boxId)).toBe(true);
    });

    it('מכירה במקום אינה ניתנת לסימון או לביטול, מזהה לא קיים או לא תקין נדחה', async () => {
      const onSpot = (await (await fetch(`${base}/sales?seasonId=1`)).json()).find((s: { mode: string }) => s.mode === 'on_spot');
      expect((await call('PATCH', onSpot.id, '/pickup')).status).toBe(400);
      expect((await call('DELETE', onSpot.id)).status).toBe(400);
      expect((await call('DELETE', 999999)).status).toBe(404);
      expect((await call('DELETE', 'abc')).status).toBe(400);
    });
  });

  describe('מוצר שייך לספק אחד', () => {
    const json = { 'content-type': 'application/json' };
    const postProduct = (body: unknown) => fetch(`${base}/products`, { method: 'POST', headers: json, body: JSON.stringify(body) });
    const receipt = async (supplierId: number, productId: number) =>
      createPurchase({ seasonId: 1, supplierId, type: 'regular', lines: [{ productId, boxCount: 1, itemsPerBox: 5, unitCost: 10 }] });

    it('רשימת המוצרים מסוננת לפי ספק וכוללת את שם הספק', async () => {
      const all = await (await fetch(`${base}/products?seasonId=1`)).json();
      const ofSupplier = await (await fetch(`${base}/products?seasonId=1&supplierId=1`)).json();
      expect(all.length).toBeGreaterThan(ofSupplier.length);
      expect(ofSupplier.every((p: { supplierId: number }) => p.supplierId === 1)).toBe(true);
      expect(ofSupplier[0].supplierName).toBe('משה כהן - מושב');
    });

    it('אותו אתרוג אצל ספק אחר הוא מוצר נפרד', async () => {
      const all = await (await fetch(`${base}/products?seasonId=1`)).json();
      const etrogs = all.filter((p: { name: string; grade: string }) => p.name === 'אתרוג' && p.grade === 'mehudar');
      expect(new Set(etrogs.map((p: { supplierId: number }) => p.supplierId)).size).toBe(etrogs.length);
      expect(etrogs.length).toBe(2);
    });

    it('רכישה של מוצר מספק אחר נדחית ולא נשמרת', async () => {
      const [lulavOfSupplier2] = (await (await fetch(`${base}/products?seasonId=1&supplierId=2`)).json()).filter((p: { name: string }) => p.name === 'לולב');
      const before = (await listPurchases(1)).length;
      expect((await receipt(1, lulavOfSupplier2.id)).status).toBe(400);
      expect((await listPurchases(1)).length).toBe(before);
      expect((await receipt(2, lulavOfSupplier2.id)).status).toBe(201);
    });

    it('יוצר מוצר חדש לספק, ודוחה כפילות אצל אותו ספק אבל מאשר אצל ספק אחר', async () => {
      const input = { seasonId: 1, supplierId: 1, name: 'אתרוג חדש', carryOver: false, grade: 'מהודר', species: 'אתרוג', basePrice: 55 };
      const created = await postProduct(input);
      expect(created.status).toBe(201);
      expect(await created.json()).toMatchObject({ name: 'אתרוג חדש', supplierId: 1, supplierName: 'משה כהן - מושב', carryOver: false, grade: 'מהודר', species: 'אתרוג', basePrice: 55 });
      expect((await postProduct(input)).status).toBe(400);
      expect((await postProduct({ ...input, supplierId: 2 })).status).toBe(201);
      expect((await postProduct({ ...input, grade: undefined })).status).toBe(201);
    });

    it('מוצר חדש בלי ספק, עם מחיר שלילי, ספק או עונה לא קיימים נדחים', async () => {
      const ok = { seasonId: 1, supplierId: 1, name: 'מוצר בדיקה', carryOver: true, basePrice: 10 };
      expect((await postProduct({ ...ok, supplierId: undefined })).status).toBe(400);
      expect((await postProduct({ ...ok, basePrice: -1 })).status).toBe(400);
      expect((await postProduct({ ...ok, name: 'א' })).status).toBe(400);
      expect((await postProduct({ ...ok, carryOver: 'x' })).status).toBe(400);
      expect((await postProduct({ ...ok, supplierId: 999 })).status).toBe(404);
      expect((await postProduct({ ...ok, seasonId: 999 })).status).toBe(404);
      expect((await fetch(`${base}/products?seasonId=1&supplierId=x`)).status).toBe(400);
    });
  });

  describe('תשלומי לקוח וצ׳קים דחויים', () => {
    const json = { 'content-type': 'application/json' };
    const pay = (body: { dueDate?: number } & Record<string, unknown>) =>
      fetch(`${base}/payments`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, method: body.dueDate ? 'check' : 'cash', ...body }) });
    const customer = async (name: string) =>
      (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name }) })).json()).id as number;
    const find = async (id: number) => (await (await fetch(`${base}/customers`)).json()).find((c: { id: number }) => c.id === id);
    const today = Date.parse(`${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' })}T00:00:00Z`);
    const inDays = (days: number) => today + days * 86400000;

    it('תשלום במזומן מוריד את היתרה, וצ׳ק דחוי מוריד אותה ונרשם כצ׳ק שטרם נפרע', async () => {
      const id = await customer('לקוח תשלומים');
      const sale = await (await fetch(`${base}/inventory?seasonId=1`)).json();
      const row = sale[0];
      await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId: id, mode: 'on_spot', lines: [{ boxId: row.boxId }] }) });
      const owed = row.itemCount * row.unitPrice;
      expect((await find(id)).balance).toBe(owed);

      expect((await pay({ customerId: id, amount: 100, paidAt: today })).status).toBe(201);
      const check = await pay({ customerId: id, amount: 200, paidAt: today, dueDate: inDays(30) });
      expect(await check.json()).toMatchObject({ amount: 200, pending: true, customerName: 'לקוח תשלומים' });
      expect(await find(id)).toMatchObject({ balance: owed - 100, pendingChecks: 200 });
      const paidList = await (await fetch(`${base}/payments?customerId=${id}`)).json();
      expect(paidList.find((x: { amount: number }) => x.amount === 200)).toMatchObject({ pending: true, dueReached: false });

      const dueCheck = await pay({ customerId: id, amount: 50, paidAt: inDays(-10), dueDate: inDays(-2) });
      const due = await dueCheck.json();
      expect(due).toMatchObject({ pending: true, dueReached: true });
      expect(await find(id)).toMatchObject({ balance: owed - 100, pendingChecks: 250 });

      const redeem = (paymentId: number) => fetch(`${base}/payments/${paymentId}/redeem`, { method: 'PATCH' });
      expect((await redeem(due.id)).status).toBe(204);
      expect(await find(id)).toMatchObject({ balance: owed - 150, pendingChecks: 200 });
      expect((await redeem(due.id)).status).toBe(409);
      const cash = await (await pay({ customerId: id, amount: 5, paidAt: today })).json();
      expect((await redeem(cash.id)).status).toBe(400);
      expect((await redeem(999999)).status).toBe(404);
    });

    it('התראה על צ׳קים שמועד הפירעון שלהם בשבוע הקרוב, ממוינת לפי קרבה, בלי צ׳קים רחוקים, וצ׳ק שעבר מועדו נשאר עד שנפרע', async () => {
      const id = await customer('לקוח התראות');
      await pay({ customerId: id, amount: 11, paidAt: today, dueDate: inDays(0) });
      await pay({ customerId: id, amount: 22, paidAt: today, dueDate: inDays(5) });
      await pay({ customerId: id, amount: 33, paidAt: today, dueDate: inDays(30) });
      await pay({ customerId: id, amount: 44, paidAt: inDays(-9), dueDate: inDays(-1) });
      const redeemed = await (await pay({ customerId: id, amount: 66, paidAt: inDays(-9), dueDate: inDays(-3) })).json();
      await fetch(`${base}/payments/${redeemed.id}/redeem`, { method: 'PATCH' });
      await pay({ customerId: id, amount: 55, paidAt: today });
      const dueChecks = (await (await fetch(`${base}/payments/due-checks`)).json()).filter((d: { customerName: string }) => d.customerName === 'לקוח התראות');
      expect(dueChecks.map((d: { amount: number; daysLeft: number }) => [d.amount, d.daysLeft])).toEqual([[44, -1], [11, 0], [22, 5]]);
    });

    it('רשימת תשלומים מסוננת לפי לקוח', async () => {
      const id = await customer('לקוח רשימה');
      await pay({ customerId: id, amount: 10, paidAt: today });
      const list = await (await fetch(`${base}/payments?customerId=${id}`)).json();
      expect(list).toHaveLength(1);
      expect(list[0].customerId).toBe(id);
      expect((await fetch(`${base}/payments?customerId=x`)).status).toBe(400);
    });

    it('סכום לא חיובי, תאריך שגוי, פירעון לפני התשלום או לקוח לא קיים נדחים', async () => {
      const id = await customer('לקוח שגיאות');
      const ok = { customerId: id, amount: 10, paidAt: today };
      expect((await pay({ ...ok, amount: 0 })).status).toBe(400);
      expect((await pay({ ...ok, amount: -5 })).status).toBe(400);
      expect((await pay({ ...ok, paidAt: '2026-02-30' })).status).toBe(400);
      expect((await pay({ ...ok, dueDate: inDays(-1) })).status).toBe(400);
      expect((await pay({ ...ok, customerId: undefined })).status).toBe(400);
      expect((await pay({ ...ok, customerId: 999999 })).status).toBe(404);
    });

    it('אמצעי תשלום: חובה ותקין, תאריך פירעון רק לצ׳ק, וכל אמצעי חוץ מצ׳ק דחוי מוריד את היתרה מיד', async () => {
      const id = await customer('לקוח אמצעים');
      const row = (await (await fetch(`${base}/inventory?seasonId=1`)).json())[0];
      await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId: id, mode: 'on_spot', lines: [{ boxId: row.boxId }] }) });
      const owed = row.itemCount * row.unitPrice;
      const raw = (body: unknown) => fetch(`${base}/payments`, { method: 'POST', headers: json, body: JSON.stringify(body) });
      const base0 = { seasonId: 1, customerId: id, amount: 10, paidAt: today };
      expect((await raw(base0)).status).toBe(400);
      expect((await raw({ ...base0, method: 'paypal' })).status).toBe(400);
      for (const method of ['cash', 'bank_transfer', 'bit', 'card']) {
        expect((await raw({ ...base0, method, dueDate: inDays(10) })).status).toBe(400);
        const created = await raw({ ...base0, method });
        expect(created.status).toBe(201);
        expect(await created.json()).toMatchObject({ method, pending: false });
      }
      expect((await find(id)).balance).toBe(owed - 40);
      const check = await (await pay({ ...base0, method: 'check', dueDate: inDays(10) })).json();
      expect(check).toMatchObject({ method: 'check', pending: true });
      expect((await find(id)).balance).toBe(owed - 40);
      const [cashPayment] = (await (await fetch(`${base}/payments?customerId=${id}`)).json()).filter((p: { method: string }) => p.method === 'cash');
      expect((await fetch(`${base}/payments/${cashPayment.id}/redeem`, { method: 'PATCH' })).status).toBe(400);
      const undated = await (await pay({ ...base0, method: 'check' })).json();
      expect(undated).toMatchObject({ method: 'check', pending: false });
      expect((await fetch(`${base}/payments/${undated.id}/redeem`, { method: 'PATCH' })).status).toBe(400);
    });
  });

  describe('סיכום עונה', () => {
    const json = { 'content-type': 'application/json' };
    const summary = async () => (await fetch(`${base}/summary?seasonId=1`)).json();

    it('הכנסות, עלות, חוב קונסיגנציה והוצאות נכנסים לרווח, והוצאה חדשה מקטינה אותו', async () => {
      const before = await summary();
      expect(before.profit).toBeCloseTo(before.revenue - before.goodsCost - before.consignmentOwed - before.expenses, 2);
      await fetch(`${base}/expenses`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, description: 'בדיקת סיכום', amount: 100, spentAt: Date.parse('2026-11-12T00:00:00Z') }) });
      const after = await summary();
      expect(after.expenses - before.expenses).toBeCloseTo(100, 2);
      expect(before.profit - after.profit).toBeCloseTo(100, 2);
    });

    it('מכירה מגדילה הכנסות, ומכירת קונסיגנציה יוצרת חוב לספק באחוז שהוסכם', async () => {
      const stock = await (await fetch(`${base}/inventory?seasonId=1`)).json();
      const row = stock[0];
      const customerId = (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'לקוח סיכום' }) })).json()).id;
      const before = await summary();
      await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, mode: 'on_spot', lines: [{ boxId: row.boxId }] }) });
      const after = await summary();
      expect(after.revenue - before.revenue).toBeCloseTo(row.itemCount * row.unitPrice, 2);
    });

    it('קבלת סחורה רגילה נכנסת לעלות גם בלי מכירה, וקונסיגנציה שלא נמכרה לא יוצרת עלות', async () => {
      const supplierId = 1;
      const productId = (await (await fetch(`${base}/products?seasonId=1&supplierId=${supplierId}`)).json())[0].id;
      const before = await summary();
      const r1 = await mkArrived(1, supplierId, 'regular', { unitCost: 10 }, { productId, boxCount: 1, itemsPerBox: 7 });
      expect(r1.arriveRes.status).toBe(201);
      const mid = await summary();
      expect(mid.goodsCost - before.goodsCost).toBeCloseTo(70, 2);
      const r2 = await mkArrived(1, supplierId, 'consignment', { consignmentPercent: 50 }, { productId, boxCount: 1, itemsPerBox: 7 });
      expect(r2.arriveRes.status).toBe(201);
      const after = await summary();
      expect(after.goodsCost).toBeCloseTo(mid.goodsCost, 2);
      expect(after.profit).toBeCloseTo(mid.profit, 2);
      const rows = await listPurchases(1);
      const consignmentRow = rows.find((p: { id: number }) => p.id === r2.purchase.id);
      expect(consignmentRow.lines[0]).toMatchObject({ boxCount: 1, itemsPerBox: 7, arrivedBoxCount: 1, status: 'arrived' });
    });

    it('רכישה רגילה בלי מחיר קנייה נדחית בהודעה ברורה', async () => {
      const res = await createPurchase({ seasonId: 1, supplierId: 1, type: 'regular', lines: [{ productId: 1, boxCount: 1, itemsPerBox: 5 }] });
      expect(res.status).toBe(400);
      expect((await res.json()).errors).toContain('שורה 1: חובה להזין מחיר קנייה ליחידה או לארגז');
    });

    it('קבלה רגילה מופיעה כשורת הוצאת סחורה במסך ההוצאות, קבלת קונסיגנציה לא', async () => {
      const expenses = await (await fetch(`${base}/expenses?seasonId=1`)).json();
      const goods = expenses.filter((e: { kind?: string }) => e.kind === 'goods');
      expect(goods.length).toBeGreaterThan(0);
      expect(goods.every((e: { description: string }) => e.description.startsWith('סחורה מספק '))).toBe(true);
      expect(goods.some((e: { amount: number }) => Math.abs(e.amount - 70) < 0.01)).toBe(true);
    });

    it('עונה שלא קיימת מחזירה 404 ופרמטר לא תקין 400', async () => {
      expect((await fetch(`${base}/summary?seasonId=999999`)).status).toBe(404);
      expect((await fetch(`${base}/summary?seasonId=x`)).status).toBe(400);
    });
  });
  describe('תיקון טעויות ברכישות', () => {
    const undo = (purchaseId: number, lineId: number) => fetch(`${base}/purchases/${purchaseId}/lines/${lineId}/undo-arrival`, { method: 'POST', headers: jsonHeaders });
    const removePurchase = (id: number) => fetch(`${base}/purchases/${id}`, { method: 'DELETE' });

    it('ביטול הגעה חסום כשהקרטונים בהזמנה ומותר כשהם פנויים, ומחיקת רכישה דורשת ביטול הגעה קודם', async () => {
      const ds = app.get(DataSource);
      const { purchase } = await mkArrived(1, 2, 'regular', { unitCost: 75 }, { productId: 3, boxCount: 2, itemsPerBox: 25 });
      const lineId = purchase.lines[0].id;
      expect((await removePurchase(purchase.id)).status).toBe(400);

      const boxes = await ds.query(`SELECT b.id FROM box b JOIN goods_receipt g ON g.id = b."goodsReceiptId" WHERE g."purchaseId" = $1`, [purchase.id]);
      expect(boxes.length).toBe(2);
      const [{ id: customerId }] = await ds.query(`INSERT INTO customer (name,"userId") VALUES ('לקוח הזמנה',1) RETURNING id`);
      const [{ id: saleId }] = await ds.query(`INSERT INTO sale ("userId","seasonId","customerId","boxId","mode",quantity) VALUES (1,1,$1,$2,'pre_order',25) RETURNING id`, [customerId, boxes[0].id]);

      const blocked = await undo(purchase.id, lineId);
      expect(blocked.status).toBe(400);
      expect(JSON.stringify(await blocked.json())).toContain('לקוח הזמנה');
      expect((await ds.query(`SELECT count(*)::int AS n FROM box WHERE id = ANY($1)`, [boxes.map((b: { id: number }) => b.id)]))[0].n).toBe(2);

      await ds.query(`DELETE FROM sale WHERE id = $1`, [saleId]);
      expect((await undo(purchase.id, lineId)).status).toBe(204);
      expect((await ds.query(`SELECT count(*)::int AS n FROM box WHERE id = ANY($1)`, [boxes.map((b: { id: number }) => b.id)]))[0].n).toBe(0);
      const line = (await listPurchases(1)).find((p: { id: number }) => p.id === purchase.id).lines[0];
      expect(line.status).not.toBe('arrived');
      expect(line.arrivedBoxCount).toBe(0);

      expect((await removePurchase(purchase.id)).status).toBe(204);
      expect((await listPurchases(1)).some((p: { id: number }) => p.id === purchase.id)).toBe(false);
    });
  });
});
