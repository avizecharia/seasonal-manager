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
      controllers: [SaleController, CustomerController, SeasonController, SupplierController, ProductController, InventoryController, GoodsReceiptController],
      providers: [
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
      seasonId: 1, supplierId: 1, type: 'regular', unitCost: 75, receivedAt: '2026-09-20',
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

  describe('מכירה בחנות', () => {
    const postSale = (body: unknown) =>
      fetch(`${base}/sales`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const newCustomer = async () => {
      const res = await fetch(`${base}/customers`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'קונה בחנות' }) });
      return (await res.json()).id as number;
    };
    const rowOf = async (boxId: number) => (await inventory(1)).find((r: { boxId: number }) => r.boxId === boxId);

    it('מכירה מורידה מהמלאי, מחשבת סכום עם מחיר חריג ומחזירה אותו', async () => {
      const customerId = await newCustomer();
      const [before] = await inventory(1);
      const res = await postSale({
        seasonId: 1, customerId, mode: 'on_spot',
        lines: [{ boxId: before.boxId, quantity: 2 }, { boxId: before.boxId, quantity: 1, overridePrice: 10 }],
      });
      expect(res.status).toBe(201);
      expect(await res.json()).toEqual({ linesSaved: 2, total: 2 * before.unitPrice + 10 });
      expect((await rowOf(before.boxId)).itemCount).toBe(before.itemCount - 3);
    });

    it('מכירה מעבר למלאי נדחית ולא משנה כלום', async () => {
      const customerId = await newCustomer();
      const [row] = await inventory(1);
      const res = await postSale({ seasonId: 1, customerId, mode: 'on_spot', lines: [{ boxId: row.boxId, quantity: row.itemCount + 1 }] });
      expect(res.status).toBe(400);
      expect((await rowOf(row.boxId)).itemCount).toBe(row.itemCount);
    });

    it('פריט מעונה אחרת, לקוח לא קיים וסוג מכירה לא נתמך נדחים', async () => {
      const customerId = await newCustomer();
      const [other] = await inventory(2);
      expect((await postSale({ seasonId: 1, customerId, mode: 'on_spot', lines: [{ boxId: other.boxId, quantity: 1 }] })).status).toBe(404);
      expect((await postSale({ seasonId: 1, customerId: 999999, mode: 'on_spot', lines: [{ boxId: 1, quantity: 1 }] })).status).toBe(404);
      expect((await postSale({ seasonId: 1, customerId, mode: 'on_credit', lines: [{ boxId: 1, quantity: 1 }] })).status).toBe(400);
    });

    it('שורות כפולות על אותו פריט נבדקות יחד מול המלאי', async () => {
      const customerId = await newCustomer();
      const [row] = await inventory(1);
      const half = Math.ceil(row.itemCount / 2) + 1;
      const res = await postSale({ seasonId: 1, customerId, mode: 'on_spot', lines: [{ boxId: row.boxId, quantity: half }, { boxId: row.boxId, quantity: half }] });
      expect(res.status).toBe(400);
    });
  });

  describe('מסכי מכירות ורכישות', () => {
    const get = async (path: string) => (await fetch(`${base}${path}`)).json();

    it('רשימת מכירות כוללת לקוח, מוצר, מחיר בפועל וסכום שורה', async () => {
      const sales = await get('/sales?seasonId=1');
      expect(sales.length).toBeGreaterThan(0);
      const overridden = sales.find((s: { unitPrice: number }) => s.unitPrice === 10);
      expect(overridden).toMatchObject({ quantity: 1, lineTotal: 10, mode: 'on_spot', customerName: 'קונה בחנות' });
    });

    it('מכירות מסוננות לפי עונה', async () => {
      expect(await get('/sales?seasonId=2')).toEqual([]);
    });

    it('רשימת רכישות סופרת קרטונים ויחידות לכל קבלה', async () => {
      const purchases = await get('/goods-receipts?seasonId=1');
      const created = purchases.find((p: { boxCount: number }) => p.boxCount === 3);
      expect(created).toMatchObject({ type: 'regular', itemCount: 75, receivedAt: '2026-09-20' });
    });

    it('seasonId לא תקין נדחה', async () => {
      expect((await fetch(`${base}/sales?seasonId=1e2`)).status).toBe(400);
      expect((await fetch(`${base}/goods-receipts?seasonId=abc`)).status).toBe(400);
    });
  });

  describe('הזמנות מראש', () => {
    const post = (body: unknown) =>
      fetch(`${base}/sales`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const pickup = (id: string | number) => fetch(`${base}/sales/${id}/pickup`, { method: 'PATCH' });
    const salesList = async () => (await fetch(`${base}/sales?seasonId=1`)).json();

    it('הזמנה מראש שומרת את המלאי ומתחילה כלא נאספה, ואז אפשר לסמן אותה כנאספה', async () => {
      const customerId = (await (await fetch(`${base}/customers`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'מזמין' }) })).json()).id;
      const row = (await inventory(1))[1];
      expect((await post({ seasonId: 1, customerId, mode: 'pre_order', lines: [{ boxId: row.boxId, quantity: 1 }] })).status).toBe(201);
      expect((await inventory(1)).find((r: { boxId: number }) => r.boxId === row.boxId).itemCount).toBe(row.itemCount - 1);
      const order = (await salesList()).find((s: { customerName: string }) => s.customerName === 'מזמין');
      expect(order).toMatchObject({ mode: 'pre_order', pickedUp: false });
      expect((await pickup(order.id)).status).toBe(204);
      expect((await salesList()).find((s: { id: number }) => s.id === order.id).pickedUp).toBe(true);
      expect((await pickup(order.id)).status).toBe(400);
    });

    it('מכירה במקום לא מסומנת כנאספה, מזהה לא קיים או לא תקין נדחה', async () => {
      const onSpot = (await salesList()).find((s: { mode: string }) => s.mode === 'on_spot');
      expect((await pickup(onSpot.id)).status).toBe(400);
      expect((await pickup(999999)).status).toBe(404);
      expect((await pickup('abc')).status).toBe(400);
    });
  });
});
