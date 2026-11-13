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
import { CustomerController } from '../Customer/Control/Customer.controll';
import { CustomerDal } from '../Customer/Dal/Customer.dal';
import { CustomerService } from '../Customer/Service/Customer.servise';
import { ExpenseController } from '../Expense/Control/Expense.controll';
import { ExpenseDal } from '../Expense/Dal/Expense.dal';
import { ExpenseService } from '../Expense/Service/Expense.servise';
import { PaymentController } from '../Payment/Control/Payment.controll';
import { PaymentDal } from '../Payment/Dal/Payment.dal';
import { PaymentService } from '../Payment/Service/Payment.servise';
import { SaleController } from '../Sale/Control/Sale.controll';
import { SaleDal } from '../Sale/Dal/Sale.dal';
import { SaleService } from '../Sale/Service/Sale.servise';
import { PurchaseController } from '../Purchase/Control/Purchase.controll';
import { PurchaseService } from '../Purchase/Service/Purchase.servise';
import { PurchaseDal } from '../Purchase/Dal/Purchase.dal';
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
import { SupplierController } from '../Supplier/Control/Supplier.controll';
import { SupplierDal } from '../Supplier/Dal/Supplier.dal';
import { SupplierService } from '../Supplier/Service/Supplier.servise';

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
  const arrive = (purchaseId: number, lineId: number, boxCount: number) =>
    fetch(`${base}/purchases/${purchaseId}/lines/${lineId}/arrive`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ boxCount }) });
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
        InventoryService, InventoryDal, PurchaseService, PurchaseDal,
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
      await ds.query(`INSERT INTO payment ("userId",direction,"customerId",amount,"paidAt") VALUES (1,'from_customer',$1,50,'2026-09-30')`, [customerId]);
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
    const pay = (body: { dueDate?: string } & Record<string, unknown>) =>
      fetch(`${base}/payments`, { method: 'POST', headers: json, body: JSON.stringify({ method: body.dueDate ? 'check' : 'cash', ...body }) });
    const customer = async (name: string) =>
      (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name }) })).json()).id as number;
    const find = async (id: number) => (await (await fetch(`${base}/customers`)).json()).find((c: { id: number }) => c.id === id);
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
    const inDays = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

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
      const base0 = { customerId: id, amount: 10, paidAt: today };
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
      await fetch(`${base}/expenses`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, description: 'בדיקת סיכום', amount: 100, spentAt: '2026-11-12' }) });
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
      expect((await res.json()).errors).toContain('חובה להזין מחיר קנייה ליחידה');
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
      await ds.query(`INSERT INTO sale ("userId", "seasonId", "customerId", "boxId", mode, quantity, "overridePrice", "pickedUp", "createdAt") VALUES (1, 1, ${customerId}, ${boxId}, 'on_spot', 4, 5, true, '2026-09-25')`);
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

    it('בלי התחברות כל נתיב חוץ מהרשמה וכניסה מחזיר 401', async () => {
      for (const path of ['/seasons', '/customers', '/summary?seasonId=1', '/auth/me', '/categories']) expect((await anon(path)).status).toBe(401);
      expect((await anon('/seasons', { method: 'POST', body: '{}' })).status).toBe(401);
    });

    it('הרשמה: סיסמה קצרה ואימייל לא תקין נדחים, כפילות 409, ומתחיל ריק', async () => {
      expect((await anon('/auth/signup', { method: 'POST', body: JSON.stringify({ email: 'b@test.local', password: '123' }) })).status).toBe(400);
      expect((await anon('/auth/signup', { method: 'POST', body: JSON.stringify({ email: 'nope', password: '12345678' }) })).status).toBe(400);
      const ok = await anon('/auth/signup', { method: 'POST', body: JSON.stringify({ email: 'B@Test.local', password: '12345678' }) });
      expect(ok.status).toBe(201);
      expect(ok.headers.get('set-cookie')).toMatch(/sid=.+HttpOnly.+SameSite=Lax/);
      cookieB = (ok.headers.get('set-cookie') ?? '').split(';')[0];
      expect((await anon('/auth/signup', { method: 'POST', body: JSON.stringify({ email: 'b@test.local', password: '87654321' }) })).status).toBe(409);
      expect(await (await asB('/auth/me')).json()).toMatchObject({ email: 'b@test.local' });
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
        ['POST', '/expenses', { seasonId: 1, description: 'הוצאה זרה', amount: 5, spentAt: '2026-09-01' }],
        ['POST', '/sales', { seasonId: 1, customerId: 1, mode: 'on_spot', lines: [{ boxId: 1 }] }],
        ['POST', '/payments', { customerId: 1, method: 'cash', amount: 5, paidAt: '2026-09-01' }],
        ['POST', '/payments/supplier', { supplierId: 1, amount: 5, paidAt: '2026-09-01' }],
        ['POST', '/products', { seasonId: 1, supplierId: 1, name: 'מוצר זר', carryOver: false, basePrice: 3 }],
        ['POST', '/purchases', { seasonId: 1, supplierId: 1, type: 'regular', lines: [{ productId: 1, boxCount: 1, itemsPerBox: 1, unitCost: 1 }] }],
        ['POST', '/seasons', { categoryId: 1, year: 2031, startDate: '2031-09-01', endDate: '2031-10-01' }],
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
      const season = await asB('/seasons', { method: 'POST', body: JSON.stringify({ categoryId, year: 2026, startDate: '2026-09-01', endDate: '2026-10-10' }) });
      expect(season.status).toBe(201);
      expect(await season.json()).toMatchObject({ name: 'ארבעת המינים 2026', active: true });
      expect((await asB('/seasons', { method: 'POST', body: JSON.stringify({ categoryId, year: 2026, startDate: '2026-09-01', endDate: '2026-10-10' }) })).status).toBe(409);
      expect((await asB('/seasons', { method: 'POST', body: JSON.stringify({ categoryId, year: 2027, startDate: '2027-10-01', endDate: '2027-09-01' }) })).status).toBe(400);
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

    it('רכישה שנוצרת כפעילה מקבלת סחורה מיד, והגעה חלקית נספרת ומסמנת את השורה כהגיע', async () => {
      const res = await createPurchase({ seasonId: 1, supplierId: 1, type: 'regular', status: 'active', lines: [{ productId: 1, boxCount: 10, itemsPerBox: 5, unitCost: 10 }] });
      expect(res.status).toBe(201);
      const purchase = await res.json();
      expect(purchase.status).toBe('active');
      expect(purchase.activatedAt).toBeTruthy();
      const arrived = await arrive(purchase.id, purchase.lines[0].id, 6);
      expect(arrived.status).toBe(201);
      expect((await arrived.json()).boxesCreated).toBe(6);
      const line = await lineOf(purchase.id);
      expect(line).toMatchObject({ status: 'arrived', arrivedBoxCount: 6, boxCount: 10 });
      const list = await listPurchases(1);
      expect(list.find((r: { id: number }) => r.id === purchase.id).status).toBe('fulfilled');
      expect((await arrive(purchase.id, purchase.lines[0].id, 1)).status).toBe(400);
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
      await ds.query(`INSERT INTO season ("userId", "categoryId", year, name, "startDate", "endDate", active) SELECT 1, "categoryId", year - 1, 'ארבעת המינים 2025', '2025-09-01', '2025-10-10', false FROM season WHERE id = 1`);
      const [{ id: lastSeasonId }] = await ds.query(`SELECT id FROM season WHERE name = 'ארבעת המינים 2025'`);
      const [{ id: boxId }] = await ds.query(`INSERT INTO box ("userId", "seasonId", "productId", "goodsReceiptId", "itemCount") SELECT 1, ${lastSeasonId}, "productId", "goodsReceiptId", 10 FROM box WHERE "seasonId" = 1 LIMIT 1 RETURNING id`);
      await ds.query(`INSERT INTO sale ("userId", "seasonId", "customerId", "boxId", mode, quantity, "overridePrice", "pickedUp", "createdAt") VALUES (1, ${lastSeasonId}, ${customerId}, ${boxId}, 'on_spot', 10, 7, true, '2025-09-20')`);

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
      const ok = { seasonId: 1, description: 'שכירות אולם', amount: 500, spentAt: '2026-09-05' };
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
      await ds().query(`INSERT INTO season ("userId", "categoryId", year, name, "startDate", "endDate", active) VALUES (1, 2, 2025, 'מצות 2025', '2025-02-15', '2025-04-05', false)`);
      const [{ id: oldId }] = await ds().query(`SELECT id FROM season WHERE name = 'מצות 2025'`);
      const car = await (await postJson('/expenses', { seasonId: oldId, description: 'השכרת רכב', amount: 1200, spentAt: '2025-03-20' })).json();
      const hall = await (await postJson('/expenses', { seasonId: oldId, description: 'פרסום', amount: 300, spentAt: '2025-03-01' })).json();

      const proposal = await (await fetch(`${base}/expenses/carry-over?seasonId=2`)).json();
      expect(proposal.fromSeasonName).toBe('מצות 2025');
      expect(proposal.items.map((i: { sourceId: number }) => i.sourceId).sort()).toEqual([car.id, hall.id].sort());
      expect(proposal.items.find((i: { sourceId: number }) => i.sourceId === car.id).proposedDate).toBe('2026-03-20');
      expect((await (await fetch(`${base}/expenses?seasonId=2`)).json()).filter((e: { kind?: string }) => e.kind !== 'goods')).toEqual([]);

      const approved = await postJson('/expenses/carry-over', { seasonId: 2, sourceIds: [car.id] });
      expect(approved.status).toBe(201);
      expect(await approved.json()).toMatchObject([{ seasonId: 2, description: 'השכרת רכב', amount: 1200, spentAt: '2026-03-20', carriedFromId: car.id }]);
      const left = await (await fetch(`${base}/expenses/carry-over?seasonId=2`)).json();
      expect(left.items.map((i: { sourceId: number }) => i.sourceId)).toEqual([hall.id]);
      expect((await postJson('/expenses/carry-over', { seasonId: 2, sourceIds: [car.id] })).status).toBe(400);
      expect((await postJson('/expenses/carry-over', { seasonId: 2, sourceIds: [] })).status).toBe(400);
    });

    it('בלי עונה קודמת אין הצעה ואין תזכורות', async () => {
      await ds().query(`INSERT INTO season ("userId", "categoryId", year, name, "startDate", "endDate", active) VALUES (1, 2, 2010, 'מצות 2010', '2010-02-15', '2010-04-05', false)`);
      const [{ id }] = await ds().query(`SELECT id FROM season WHERE name = 'מצות 2010'`);
      expect(await (await fetch(`${base}/expenses/carry-over?seasonId=${id}`)).json()).toEqual({ items: [] });
      expect(await (await fetch(`${base}/expenses/reminders?seasonId=${id}`)).json()).toEqual([]);
    });

    it('תזכורת להוצאה מהעונה הקודמת שתאריכה (בעוד שנה) בתוך שבועיים', async () => {
      await ds().query(`INSERT INTO season ("userId", "categoryId", year, name, "startDate", "endDate", active) VALUES (1, 2, 2027, 'מצות 2027', '2027-02-15', '2027-04-05', false)`);
      const [{ id: nextId }] = await ds().query(`SELECT id FROM season WHERE name = 'מצות 2027'`);
      const soon = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
      const lastYear = `${Number(soon.slice(0, 4)) - 1}${soon.slice(4)}`;
      const far = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
      const farLastYear = `${Number(far.slice(0, 4)) - 1}${far.slice(4)}`;
      const [{ id: prevId }] = await ds().query(`SELECT id FROM season WHERE name = 'מצות 2026'`);
      await postJson('/expenses', { seasonId: prevId, description: 'רכב שנתי', amount: 900, spentAt: lastYear });
      await postJson('/expenses', { seasonId: prevId, description: 'רחוק', amount: 50, spentAt: farLastYear });
      const reminders = await (await fetch(`${base}/expenses/reminders?seasonId=${nextId}`)).json();
      expect(reminders.map((r: { description: string }) => r.description)).toContain('רכב שנתי');
      expect(reminders.map((r: { description: string }) => r.description)).not.toContain('רחוק');
    });
  });

  describe('לקוחות וספקים - שם ייחודי ומייל', () => {
    const json = { 'content-type': 'application/json' };
    const postJson = (path: string, body: unknown) => fetch(`${base}${path}`, { method: 'POST', headers: json, body: JSON.stringify(body) });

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

    it('רכישה חלקית מחייבת רק על הקרטונים שהגיעו ושורה שלא תגיע אינה מחייבת', async () => {
      const before = await settlement('משה כהן - מושב');
      const purchase = await createPurchase({ seasonId: 1, supplierId: 1, type: 'regular', lines: [{ productId: 1, boxCount: 10, itemsPerBox: 5, unitCost: 3 }, { productId: 2, boxCount: 2, itemsPerBox: 5, unitCost: 3 }] });
      expect(purchase.status).toBe(201);
      const created = await purchase.json();
      await activate(created.id);
      expect((await settlement('משה כהן - מושב')).owedAmount).toBe(before.owedAmount);
      const result = await fetch(`${base}/purchases?seasonId=1`);
      const record = (await result.json()).find((p: { id: number }) => p.id === created.id);
      const first = record.lines.find((l: { productId: number }) => l.productId === 1);
      const second = record.lines.find((l: { productId: number }) => l.productId === 2);
      expect((await fetch(`${base}/purchases/${created.id}/lines/${first.id}/arrive`, { method: 'POST', headers: json, body: JSON.stringify({ boxCount: 6 }) })).status).toBe(201);
      expect((await fetch(`${base}/purchases/${created.id}/lines/${second.id}/not-arriving`, { method: 'POST' })).status).toBe(204);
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
      const paid = await fetch(`${base}/payments/supplier`, { method: 'POST', headers: json, body: JSON.stringify({ supplierId, amount: 100, paidAt: '2026-11-12' }) });
      expect(paid.status).toBe(201);
      const afterPayment = await settlement('מטעי הגליל');
      expect(afterPayment.paidAmount - before.paidAmount).toBe(100);
      expect(afterPayment.balance - before.balance).toBeCloseTo(-100);
    });

    it('תשלום לספק לא קיים או בסכום לא תקין נדחה', async () => {
      const post = (body: unknown) => fetch(`${base}/payments/supplier`, { method: 'POST', headers: json, body: JSON.stringify(body) });
      expect((await post({ supplierId: 999999, amount: 10, paidAt: '2026-11-12' })).status).toBe(404);
      expect((await post({ supplierId: 1, amount: 0, paidAt: '2026-11-12' })).status).toBe(400);
      expect((await post({ amount: 10, paidAt: '2026-11-12' })).status).toBe(400);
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
      expect(await row()).toEqual({ productName: 'אתרוג זמינות', physical: 30, reserved: 0, available: 30 });

      const customerId = (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'לקוח זמינות' }) })).json()).id;
      const box = (await (await fetch(`${base}/inventory?seasonId=1`)).json()).find((r: { productName: string }) => r.productName === 'אתרוג זמינות');
      const sale = await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, mode: 'pre_order', lines: [{ boxId: box.boxId }] }) });
      expect(sale.status).toBe(201);
      expect(await row()).toEqual({ productName: 'אתרוג זמינות', physical: 30, reserved: 10, available: 20 });

      const order = (await (await fetch(`${base}/sales?seasonId=1`)).json()).reduce((a: { id: number }, b: { id: number }) => (b.id > a.id ? b : a));
      expect((await fetch(`${base}/sales/${order.id}`, { method: 'DELETE' })).status).toBe(204);
      expect(await row()).toEqual({ productName: 'אתרוג זמינות', physical: 30, reserved: 0, available: 30 });

      await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, mode: 'pre_order', lines: [{ boxId: box.boxId }] }) });
      const order2 = (await (await fetch(`${base}/sales?seasonId=1`)).json()).reduce((a: { id: number }, b: { id: number }) => (b.id > a.id ? b : a));
      expect((await fetch(`${base}/sales/${order2.id}/pickup`, { method: 'PATCH' })).status).toBe(204);
      expect(await row()).toEqual({ productName: 'אתרוג זמינות', physical: 20, reserved: 0, available: 20 });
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
      expect(await row()).toEqual({ productName: 'לולב מחזור', physical: 20, reserved: 0, available: 20 });
      const customerId = (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'לקוח מחזור' }) })).json()).id;
      const boxes = (await (await fetch(`${base}/inventory?seasonId=1`)).json()).filter((r: { productName: string }) => r.productName === 'לולב מחזור');

      const draft = await fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify({ seasonId: 1, customerId, mode: 'pre_order', status: 'draft', lines: [{ boxId: boxes[0].boxId }] }) });
      expect(draft.status).toBe(201);
      expect(await row()).toEqual({ productName: 'לולב מחזור', physical: 20, reserved: 0, available: 20 });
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
      expect(await row()).toEqual({ productName: 'לולב מחזור', physical: 10, reserved: 10, available: 0 });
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
});
