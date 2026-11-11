import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from 'pg';
import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from '../database/data-source';
import { SeedService } from '../database/seed.service';
import { ALL_ENTITIES } from '../entities/entities';
import { CustomerController } from '../Customer/Control/Customer.controll';
import { CustomerDal } from '../Customer/Dal/Customer.dal';
import { CustomerService } from '../Customer/Service/Customer.servise';
import { PaymentController } from '../Payment/Control/Payment.controll';
import { PaymentDal } from '../Payment/Dal/Payment.dal';
import { PaymentService } from '../Payment/Service/Payment.servise';
import { SaleController } from '../Sale/Control/Sale.controll';
import { SaleDal } from '../Sale/Dal/Sale.dal';
import { SaleService } from '../Sale/Service/Sale.servise';
import { GoodsReceiptController } from '../GoodsReceipt/Control/GoodsReceipt.controll';
import { GoodsReceiptDal } from '../GoodsReceipt/Dal/GoodsReceipt.dal';
import { GoodsReceiptService } from '../GoodsReceipt/Service/GoodsReceipt.servise';
import { InventoryController } from '../Inventory/Control/Inventory.controll';
import { InventoryDal } from '../Inventory/Dal/Inventory.dal';
import { InventoryService } from '../Inventory/Service/Inventory.servise';
import { ProductController } from '../Product/Control/Product.controll';
import { ProductDal } from '../Product/Dal/Product.dal';
import { ProductService } from '../Product/Service/Product.servise';
import { SeasonController } from '../Season/Control/Season.controll';
import { SeasonDal } from '../Season/Dal/Season.dal';
import { SeasonService } from '../Season/Service/Season.servise';
import { SupplierController } from '../Supplier/Control/Supplier.controll';
import { SupplierDal } from '../Supplier/Dal/Supplier.dal';
import { SupplierService } from '../Supplier/Service/Supplier.servise';

const url = process.env['DATABASE_URL'];
const d = url ? describe : describe.skip;

d('API מול PostgreSQL', () => {
  const schema = `test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  let app: INestApplication;
  let base: string;

  const post = (body: unknown) =>
    fetch(`${base}/goods-receipts`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const inventory = async (seasonId: number) => (await fetch(`${base}/inventory?seasonId=${seasonId}`)).json();

  beforeAll(async () => {
    const c = new Client({ connectionString: url });
    await c.connect();
    await c.query(`CREATE SCHEMA "${schema}"`);
    await c.end();
    const mod = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot(buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema })),
        TypeOrmModule.forFeature(ALL_ENTITIES),
      ],
      controllers: [PaymentController, SaleController, CustomerController, SeasonController, SupplierController, ProductController, InventoryController, GoodsReceiptController],
      providers: [
        PaymentService, PaymentDal,
        SaleService, SaleDal, CustomerService, CustomerDal, SeasonService, SeasonDal, SupplierService, SupplierDal, ProductService, ProductDal,
        InventoryService, InventoryDal, GoodsReceiptService, GoodsReceiptDal, SeedService,
      ],
    }).compile();
    app = mod.createNestApplication();
    await app.init();
    await mod.get(SeedService).seed();
    await app.listen(0);
    base = await app.getUrl();
  }, 60000);

  afterAll(async () => {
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
    expect(await app.get(SeedService).seed()).toBe(false);
    expect((await inventory(1)).length).toBe(6);
  });

  it('קבלה רגילה יוצרת קרטונים ומופיעה במלאי', async () => {
    const res = await post({
      seasonId: 1, supplierId: 2, type: 'regular', unitCost: 75, receivedAt: '2026-09-20',
      lines: [{ productId: 3, boxCount: 3, itemsPerBox: 25 }],
    });
    expect(res.status).toBe(201);
    expect((await res.json()).boxesCreated).toBe(3);
    const rows = await inventory(1);
    expect(rows.length).toBe(9);
    expect(rows.filter((r: { itemCount: number; goodsType: string }) => r.itemCount === 25 && r.goodsType === 'regular').length).toBe(3);
  });

  it('קונסיגנציה נשמרת עם אחוז ומסומנת במלאי', async () => {
    const res = await post({
      seasonId: 2, supplierId: 4, type: 'consignment', consignmentPercent: 22.5, receivedAt: '2026-02-25',
      lines: [{ productId: 7, boxCount: 1, itemsPerBox: 60 }],
    });
    expect(res.status).toBe(201);
    const rows = await inventory(2);
    expect(rows.at(-1)).toMatchObject({ productName: 'מצה מכונה', itemCount: 60, goodsType: 'consignment' });
    const ds = app.get(DataSource);
    const [{ consignmentPercent }] = await ds.query(`SELECT "consignmentPercent" FROM goods_receipt ORDER BY id DESC LIMIT 1`);
    expect(Number(consignmentPercent)).toBe(22.5);
  });

  it('מוצר מקטגוריה אחרת נדחה ושום דבר לא נשמר (טרנזקציה)', async () => {
    const before = (await inventory(1)).length;
    const res = await post({
      seasonId: 1, supplierId: 1, type: 'regular', receivedAt: '2026-09-21',
      lines: [{ productId: 1, boxCount: 2, itemsPerBox: 10 }, { productId: 6, boxCount: 1, itemsPerBox: 10 }],
    });
    expect(res.status).toBe(400);
    expect((await inventory(1)).length).toBe(before);
    const [{ count }] = await app.get(DataSource).query(`SELECT count(*)::int AS count FROM goods_receipt WHERE "receivedAt" = '2026-09-21'`);
    expect(count).toBe(0);
  });

  it('עונה, ספק או מוצר שלא קיימים: 404', async () => {
    const line = [{ productId: 1, boxCount: 1, itemsPerBox: 1 }];
    expect((await post({ seasonId: 999, supplierId: 1, type: 'regular', receivedAt: '2026-09-21', lines: line })).status).toBe(404);
    expect((await post({ seasonId: 1, supplierId: 999, type: 'regular', receivedAt: '2026-09-21', lines: line })).status).toBe(404);
    expect((await post({ seasonId: 1, supplierId: 1, type: 'regular', receivedAt: '2026-09-21', lines: [{ productId: 999, boxCount: 1, itemsPerBox: 1 }] })).status).toBe(404);
  });

  it.each([
    ['אחוז חסר בקונסיגנציה', { type: 'consignment' }],
    ['SQL injection בסוג', { type: "regular'; DROP TABLE box;--" }],
    ['כמות שלילית', { lines: [{ productId: 1, boxCount: -1, itemsPerBox: 5 }] }],
    ['כמות ענקית', { lines: [{ productId: 1, boxCount: 100000, itemsPerBox: 5 }] }],
    ['תאריך לא חוקי', { receivedAt: '2026-13-45' }],
  ])('קלט לא תקין נדחה עם 400: %s', async (_name, patch) => {
    const res = await post({
      seasonId: 1, supplierId: 1, type: 'regular', receivedAt: '2026-09-22',
      lines: [{ productId: 1, boxCount: 1, itemsPerBox: 5 }], ...patch,
    });
    expect(res.status).toBe(400);
    const body = await res.text();
    expect(body).not.toMatch(/stack|node_modules|QueryFailed/i);
  });

  it('גוף שאינו JSON תקין נדחה', async () => {
    const res = await fetch(`${base}/goods-receipts`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad' });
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
      const [{ id: customerId }] = await ds.query(`INSERT INTO customer (name) VALUES ('לקוח יתרה') RETURNING id`);
      const [box] = await ds.query(`SELECT b.id, p."basePrice" FROM box b JOIN product p ON p.id = b."productId" WHERE b."seasonId" = 1 LIMIT 1`);
      await ds.query(`INSERT INTO sale ("seasonId","customerId","boxId","mode",quantity) VALUES (1,$1,$2,'on_spot',2)`, [customerId, box.id]);
      await ds.query(`INSERT INTO sale ("seasonId","customerId","boxId","mode",quantity,"overridePrice") VALUES (1,$1,$2,'on_credit',1,10)`, [customerId, box.id]);
      await ds.query(`INSERT INTO payment (direction,"customerId",amount,"paidAt") VALUES ('from_customer',$1,50,'2026-09-30')`, [customerId]);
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
      expect((await sale([{ boxId: row.boxId }], { mode: 'on_credit' })).status).toBe(400);
      expect(await stillInInventory(row.boxId)).toBe(true);
      expect((await sale([{ boxId: row.boxId, quantity: 1 }])).status).toBe(201);
      expect((await sale([{ boxId: row.boxId }])).status).toBe(400);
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

    it('רשימת רכישות סופרת קרטונים ויחידות לכל קבלה', async () => {
      const purchases = await get('/goods-receipts?seasonId=1');
      expect(purchases.find((p: { boxCount: number }) => p.boxCount === 3)).toMatchObject({ type: 'regular', itemCount: 75, receivedAt: '2026-09-20' });
    });

    it('seasonId לא תקין נדחה', async () => {
      expect((await fetch(`${base}/sales?seasonId=1e2`)).status).toBe(400);
      expect((await fetch(`${base}/goods-receipts?seasonId=abc`)).status).toBe(400);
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
    const receipt = (supplierId: number, productId: number) =>
      post({ seasonId: 1, supplierId, type: 'regular', receivedAt: '2026-09-23', lines: [{ productId, boxCount: 1, itemsPerBox: 5 }] });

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
      const before = (await inventory(1)).length;
      expect((await receipt(1, lulavOfSupplier2.id)).status).toBe(400);
      expect((await inventory(1)).length).toBe(before);
      expect((await receipt(2, lulavOfSupplier2.id)).status).toBe(201);
    });

    it('יוצר מוצר חדש לספק, ודוחה כפילות אצל אותו ספק אבל מאשר אצל ספק אחר', async () => {
      const input = { seasonId: 1, supplierId: 1, name: 'אתרוג חדש', grade: 'b', species: 'etrog', basePrice: 55 };
      const created = await postProduct(input);
      expect(created.status).toBe(201);
      expect(await created.json()).toMatchObject({ name: 'אתרוג חדש', supplierId: 1, supplierName: 'משה כהן - מושב', basePrice: 55 });
      expect((await postProduct(input)).status).toBe(400);
      expect((await postProduct({ ...input, supplierId: 2 })).status).toBe(201);
      expect((await postProduct({ ...input, grade: undefined })).status).toBe(201);
    });

    it('מוצר חדש בלי ספק, עם מחיר שלילי, ספק או עונה לא קיימים נדחים', async () => {
      const ok = { seasonId: 1, supplierId: 1, name: 'מוצר בדיקה', basePrice: 10 };
      expect((await postProduct({ ...ok, supplierId: undefined })).status).toBe(400);
      expect((await postProduct({ ...ok, basePrice: -1 })).status).toBe(400);
      expect((await postProduct({ ...ok, name: 'א' })).status).toBe(400);
      expect((await postProduct({ ...ok, supplierId: 999 })).status).toBe(404);
      expect((await postProduct({ ...ok, seasonId: 999 })).status).toBe(404);
      expect((await fetch(`${base}/products?seasonId=1&supplierId=x`)).status).toBe(400);
    });
  });

  describe('תשלומי לקוח וצ׳קים דחויים', () => {
    const json = { 'content-type': 'application/json' };
    const pay = (body: unknown) => fetch(`${base}/payments`, { method: 'POST', headers: json, body: JSON.stringify(body) });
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
      expect(await find(id)).toMatchObject({ balance: owed - 300, pendingChecks: 200 });

      const paidCheck = await pay({ customerId: id, amount: 50, paidAt: inDays(-10), dueDate: inDays(-2) });
      expect((await paidCheck.json()).pending).toBe(false);
      expect((await find(id)).pendingChecks).toBe(200);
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
  });

  describe('דו"ח לקוח לעונה שעברה', () => {
    const json = { 'content-type': 'application/json' };
    const report = (customerId: number, seasonId: number) => fetch(`${base}/customers/${customerId}/last-season-report?seasonId=${seasonId}`);

    it('מחזיר את מכירות העונה של השנה הקודמת באותה קטגוריה, ולא את העונה הנוכחית', async () => {
      const customerId = (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'לקוח דו"ח' }) })).json()).id as number;
      const ds = app.get(DataSource);
      await ds.query(`INSERT INTO season ("categoryId", year, name, "startDate", "endDate", active) SELECT "categoryId", year - 1, 'ארבעת המינים 2025', '2025-09-01', '2025-10-10', false FROM season WHERE id = 1`);
      const [{ id: lastSeasonId }] = await ds.query(`SELECT id FROM season WHERE name = 'ארבעת המינים 2025'`);
      const [{ id: boxId }] = await ds.query(`INSERT INTO box ("seasonId", "productId", "goodsReceiptId", "itemCount") SELECT ${lastSeasonId}, "productId", "goodsReceiptId", 10 FROM box WHERE "seasonId" = 1 LIMIT 1 RETURNING id`);
      await ds.query(`INSERT INTO sale ("seasonId", "customerId", "boxId", mode, quantity, "overridePrice", "pickedUp", "createdAt") VALUES (${lastSeasonId}, ${customerId}, ${boxId}, 'on_spot', 10, 7, true, '2025-09-20')`);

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
});
