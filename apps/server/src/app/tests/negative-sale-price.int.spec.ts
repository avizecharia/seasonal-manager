import { AssistantLowStockDal } from '../Assistant/Dal/AssistantLowStock.dal';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from 'pg';
import { DataSource } from 'typeorm';
import { GoodsType, SaleMode } from '@seasonal-manager/shared-types';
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

d('מחיר מכירה שלילי מול PostgreSQL', () => {
  const schema = `test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  let app: INestApplication;
  let base: string;

  const json = { 'content-type': 'application/json' };
  const createSale = (body: unknown) => fetch(`${base}/sales`, { method: 'POST', headers: json, body: JSON.stringify(body) });
  const createProduct = (body: unknown) => fetch(`${base}/products`, { method: 'POST', headers: json, body: JSON.stringify(body) });
  const newCustomer = async (name: string) =>
    (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name }) })).json()).id;
  const inventory = async (seasonId: number) => (await fetch(`${base}/inventory?seasonId=${seasonId}`)).json();
  const saleRow = async (boxId: number) =>
    (await app.get(DataSource).query('SELECT id, revision FROM sale WHERE "boxId" = $1 ORDER BY id DESC LIMIT 1', [boxId]))[0];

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

  const boxOf = (rows: { goodsType: string; itemCount: number; boxId: number }[], type: GoodsType, itemCount: number) => {
    const box = rows.find((r) => r.goodsType === type && r.itemCount === itemCount);
    if (!box) throw new Error(`missing ${type} box of ${itemCount}`);
    return box;
  };

  describe('מחיר שלילי ואפס במכירה', () => {
    it('מחיר שלילי ומחיר אפס מותרים בסחורה רגילה, עד הרצפה', async () => {
      const inv = await inventory(1);
      const customerId = await newCustomer('לקוח מחיר שלילי');

      const tooLow = await createSale({ seasonId: 1, customerId, mode: SaleMode.OnSpot, lines: [{ boxId: boxOf(inv, GoodsType.Regular, 12).boxId, overridePrice: -1000000.01 }] });
      expect(tooLow.status).toBe(400);

      const negative = await createSale({ seasonId: 1, customerId, mode: SaleMode.OnSpot, lines: [{ boxId: boxOf(inv, GoodsType.Regular, 12).boxId, overridePrice: -2.5 }] });
      expect(negative.status).toBe(201);
      expect((await negative.json()).total).toBe(-30);

      const zero = await createSale({ seasonId: 1, customerId, mode: SaleMode.OnSpot, lines: [{ boxId: boxOf(inv, GoodsType.Regular, 20).boxId, overridePrice: 0 }] });
      expect(zero.status).toBe(201);
      expect((await zero.json()).total).toBe(0);
    });

    it('מחיר שלילי נדחה בקונסיגנציה עם הודעה ברורה, ואפס מותר', async () => {
      const inv = await inventory(1);
      const customerId = await newCustomer('לקוח קונסיגנציה');

      const rejected = await createSale({ seasonId: 1, customerId, mode: SaleMode.OnSpot, lines: [{ boxId: boxOf(inv, GoodsType.Consignment, 200).boxId, overridePrice: -1 }] });
      expect(rejected.status).toBe(400);
      expect(JSON.stringify(await rejected.json())).toContain('מחיר שלילי אפשרי רק בסחורה רגילה, לא בקונסיגנציה');

      const zero = await createSale({ seasonId: 1, customerId, mode: SaleMode.OnSpot, lines: [{ boxId: boxOf(inv, GoodsType.Consignment, 200).boxId, overridePrice: 0 }] });
      expect(zero.status).toBe(201);
      expect((await zero.json()).total).toBe(0);
    });

    it('הזמנה מעורבת: שלילי ברגילה ואפס בקונסיגנציה עובר, שלילי בקונסיגנציה מפיל את כל ההזמנה', async () => {
      const inv = await inventory(1);
      const customerId = await newCustomer('לקוח מעורב');
      const product = await (await createProduct({ seasonId: 1, supplierId: 1, name: 'אתרוג מעורב', basePrice: 50 })).json();
      const purchase = await (await fetch(`${base}/purchases`, {
        method: 'POST', headers: json,
        body: JSON.stringify({ seasonId: 1, supplierId: 1, type: 'regular', lines: [{ productId: product.id, boxCount: 1, itemsPerBox: 10, unitCost: 30 }] }),
      })).json();
      await fetch(`${base}/purchases/${purchase.id}/activate`, { method: 'PATCH', headers: json });
      const purchaseRevision = (await app.get(DataSource).query('SELECT revision FROM purchase WHERE id = $1', [purchase.id]))[0]?.revision ?? 0;
      const arrived = await fetch(`${base}/purchases/${purchase.id}/lines/${purchase.lines[0].id}/arrive`, { method: 'POST', headers: json, body: JSON.stringify({ boxCount: 1, expectedRevision: purchaseRevision }) });
      expect(arrived.status).toBe(201);
      const regularBox = (await inventory(1)).find((r: { productName: string; boxId: number }) => r.productName === 'אתרוג מעורב');
      const consignmentBox = boxOf(inv, GoodsType.Consignment, 50);

      const ok = await createSale({ seasonId: 1, customerId, mode: SaleMode.OnSpot, lines: [{ boxId: regularBox.boxId, overridePrice: -2 }, { boxId: consignmentBox.boxId, overridePrice: 0 }] });
      expect(ok.status).toBe(201);
      expect((await ok.json()).total).toBe(-20);

      const invBefore = await inventory(1);
      const freeConsignment = invBefore.find((r: { goodsType: string }) => r.goodsType === GoodsType.Consignment);
      if (!freeConsignment) throw new Error('missing free consignment box');
      const freeRegularProduct = 'אתרוג עריכה';
      const before = (await app.get(DataSource).query('SELECT COUNT(*)::int AS count FROM sale WHERE "customerId" = $1', [customerId]))[0].count;
      const rejected = await createSale({ seasonId: 1, customerId, mode: SaleMode.OnSpot, lines: [{ boxId: freeConsignment.boxId, overridePrice: -1 }] });
      expect(rejected.status).toBe(400);
      const after = (await app.get(DataSource).query('SELECT COUNT(*)::int AS count FROM sale WHERE "customerId" = $1', [customerId]))[0].count;
      expect(after).toBe(before);
      expect((await inventory(1)).find((r: { boxId: number }) => r.boxId === freeConsignment.boxId)).toBeTruthy();
      expect(freeRegularProduct).toBeTruthy();
    });

    it('עריכת הזמנה: אותו כלל חל גם בעדכון שורות', async () => {
      const inv = await inventory(1);
      const customerId = await newCustomer('לקוח עריכה');
      const order = { seasonId: 1, customerId, mode: SaleMode.PreOrder, status: 'active' };

      const consignmentBox = boxOf(inv, GoodsType.Consignment, 100);
      const created = await createSale({ ...order, lines: [{ boxId: consignmentBox.boxId }] });
      expect(created.status).toBe(201);
      const row = await saleRow(consignmentBox.boxId);
      const rejectedEdit = await fetch(`${base}/sales/${row.id}`, {
        method: 'PATCH', headers: json,
        body: JSON.stringify({ ...order, expectedRevision: row.revision, lines: [{ boxId: consignmentBox.boxId, overridePrice: -1 }] }),
      });
      expect(rejectedEdit.status).toBe(400);
      expect(JSON.stringify(await rejectedEdit.json())).toContain('מחיר שלילי אפשרי רק בסחורה רגילה, לא בקונסיגנציה');

      const product = await (await createProduct({ seasonId: 1, supplierId: 1, name: 'אתרוג עריכה', basePrice: 50 })).json();
      const purchase = await (await fetch(`${base}/purchases`, {
        method: 'POST', headers: json,
        body: JSON.stringify({ seasonId: 1, supplierId: 1, type: 'regular', lines: [{ productId: product.id, boxCount: 1, itemsPerBox: 10, unitCost: 30 }] }),
      })).json();
      await fetch(`${base}/purchases/${purchase.id}/activate`, { method: 'PATCH', headers: json });
      const purchaseRevision = (await app.get(DataSource).query('SELECT revision FROM purchase WHERE id = $1', [purchase.id]))[0]?.revision ?? 0;
      const arrived = await fetch(`${base}/purchases/${purchase.id}/lines/${purchase.lines[0].id}/arrive`, { method: 'POST', headers: json, body: JSON.stringify({ boxCount: 1, expectedRevision: purchaseRevision }) });
      expect(arrived.status).toBe(201);

      const invAfter = await inventory(1);
      const regularBox = invAfter.find((r: { productName: string; boxId: number }) => r.productName === 'אתרוג עריכה');
      const createdOrder = await createSale({ ...order, lines: [{ boxId: regularBox.boxId, overridePrice: 40 }] });
      expect(createdOrder.status).toBe(201);
      const orderRow = await saleRow(regularBox.boxId);
      const edited = await fetch(`${base}/sales/${orderRow.id}`, {
        method: 'PATCH', headers: json,
        body: JSON.stringify({ ...order, expectedRevision: orderRow.revision, lines: [{ boxId: regularBox.boxId, overridePrice: -5 }] }),
      });
      expect(edited.status).toBe(200);
      expect((await edited.json()).total).toBe(-50);
    });
  });
});
