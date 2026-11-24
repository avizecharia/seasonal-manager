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

  const json = { 'content-type': 'application/json' };
  const createProduct = (body: unknown) => fetch(`${base}/products`, { method: 'POST', headers: json, body: JSON.stringify(body) });
  const newCustomer = async (name: string) =>
    (await (await fetch(`${base}/customers`, { method: 'POST', headers: json, body: JSON.stringify({ name }) })).json()).id;
  const mkPurchase = async (productId: number, unitCost: number, activateIt: boolean) => {
    const res = await createPurchase({
      seasonId: 1, supplierId: 1, type: 'regular',
      lines: [{ productId, boxCount: 1, itemsPerBox: 5, unitCost }],
    });
    const purchase = await res.json();
    if (activateIt) {
      await activate(purchase.id);
      await arrive(purchase.id, purchase.lines[0].id, 1);
    }
    return purchase;
  };

  describe('תמחור מוצר: עלות קנייה ומחיר מכירה', () => {
    it('מוצר נוצר עם עלות קנייה, מתעדכן ומוחזר ברשימה; בלי מחיר מכירה נדחה', async () => {
      expect((await createProduct({ seasonId: 1, supplierId: 1, name: 'בלי מחיר' })).status).toBe(400);

      const res = await createProduct({ seasonId: 1, supplierId: 1, name: 'אתרוג תימני', basePrice: 90, purchaseCost: 33 });
      expect(res.status).toBe(201);
      const product = await res.json();
      expect(product.purchaseCost).toBe(33);
      expect(product.basePrice).toBe(90);

      const upd = await fetch(`${base}/products/${product.id}`, {
        method: 'PATCH', headers: json, body: JSON.stringify({ carryOver: true, basePrice: 55, purchaseCost: 40 }),
      });
      expect(upd.status).toBe(200);
      const updated = await upd.json();
      expect(updated.basePrice).toBe(55);
      expect(updated.purchaseCost).toBe(40);

      const list = await (await fetch(`${base}/products?seasonId=1`)).json();
      const row = list.find((r: { id: number }) => r.id === product.id);
      expect(row.basePrice).toBe(55);
      expect(row.purchaseCost).toBe(40);
    });

    it('עלות אחרונה במלאי: הרכישה האחרונה מנצחת וטיוטה לא נספרת', async () => {
      const product = await (await createProduct({ seasonId: 1, supplierId: 1, name: 'הדס שושן', basePrice: 20 })).json();
      await mkPurchase(product.id, 33, true);
      await new Promise((r) => setTimeout(r, 1100));
      await mkPurchase(product.id, 44, true);
      await mkPurchase(product.id, 55, false);

      const rows = await inventory(1);
      const matching = rows.filter((r: { productName: string }) => r.productName === 'הדס שושן');
      expect(matching.length).toBe(2);
      for (const row of matching) {
        expect(row.unitPrice).toBe(20);
        expect(row.lastPurchaseCost).toBe(44);
      }
    });
  });
});
