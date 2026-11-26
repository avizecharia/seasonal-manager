import { DataSource } from 'typeorm';
import { randomUUID } from 'crypto';
import { buildDataSourceOptions } from '../database/data-source';
import { AssistantActionCore } from '../Assistant/Actions/AssistantAction.core';
import { BusinessActionAdapter } from '../Assistant/Actions/BusinessAction.adapter';
import { CatalogActionAdapter } from '../Assistant/Actions/CatalogAction.adapter';
import { runAsUser } from '../Shared/Tenant/Tenant.helpers';
import { seedFixtures } from './fixtures';
import { SupplierService } from '../Partners/Supplier/Service/Supplier.servise';
import { SupplierDal } from '../Partners/Supplier/Dal/Supplier.dal';
import { SummaryService } from '../Summary/Service/Summary.servise';
import { SummaryDal } from '../Summary/Dal/Summary.dal';
import { BoxEntity, ExpenseEntity, GoodsReceiptEntity, ProductEntity, PurchaseEntity, SupplierEntity } from '../entities/entities';
import { CustomerService } from '../Partners/Customer/Service/Customer.servise';
import { CustomerDal } from '../Partners/Customer/Dal/Customer.dal';
import { CustomerEntity, PaymentEntity, SaleEntity, SeasonEntity } from '../entities/entities';
const url = process.env.DATABASE_URL;
(url ? describe : describe.skip)('all 26 assistant action kinds: persisted-state assertions + negatives (real PostgreSQL, service layer)', () => {
  let root: DataSource, ds: DataSource, core: AssistantActionCore, conv: number; const schema = 'k26_' + Date.now();
  const as = <T>(f: () => T) => runAsUser(11, f);
  const q = async (sql: string, p: any[] = []) => ds.query(sql, p);
  const one = async (sql: string, p: any[] = []) => (await q(sql, p))[0];
  const run = async (actions: any[]) => { const r: any = await as(() => core.review(conv, randomUUID(), actions)); return as(() => core.commit(r.confirmationId ?? r.id, r.fingerprint)); };
  let s1: number, sup1: number, prod0: number; let boxes: number[];
  beforeAll(async () => {
    root = new DataSource({ type: 'postgres', url }); await root.initialize(); await root.query(`CREATE SCHEMA "${schema}"`);
    ds = new DataSource(buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema })); await ds.initialize();
    await ds.query('INSERT INTO app_user(id,email,"passwordHash") VALUES(11,$1,$2),(12,$3,$2)', ['synthetic@example.invalid', 'not-a-login', 'other@example.invalid']);
    await seedFixtures(ds, 11);
    [{ id: conv }] = await q('INSERT INTO assistant_conversation("userId",title,"createdAt","updatedAt") VALUES(11,$1,1,1) RETURNING id', ['QA']);
    core = new AssistantActionCore(ds, [new BusinessActionAdapter(), new CatalogActionAdapter()], () => true, undefined, { assert: async () => {}, afterCommit: async () => {} });
    s1 = (await one(`SELECT id FROM season WHERE "userId"=11 ORDER BY id LIMIT 1`)).id;
    sup1 = (await one(`SELECT id FROM supplier WHERE "userId"=11 ORDER BY id LIMIT 1`)).id;
    prod0 = (await one(`SELECT id FROM product WHERE "userId"=11 AND "supplierId"=$1 ORDER BY id LIMIT 1`, [sup1])).id;
    boxes = (await q(`SELECT id FROM box WHERE "userId"=11 AND "seasonId"=$1 ORDER BY id`, [s1])).map((r: any) => r.id);
  });
  afterAll(async () => { await ds?.destroy(); await root.query(`DROP SCHEMA "${schema}" CASCADE`); await root.destroy(); });

  it('customer.create/update/remove(unused: hard delete)/remove(history: archive)/restore', async () => {
    await run([{ kind: 'customer.create', input: { name: 'לקוח א' } }]);
    const c = await one(`SELECT id,phone FROM customer WHERE "userId"=11 AND name='לקוח א'`); expect(c.phone).toBeNull();
    await run([{ kind: 'customer.update', targetId: c.id, input: { phone: '050-1234567' } }]);
    expect((await one('SELECT phone FROM customer WHERE id=$1', [c.id])).phone).toBe('050-1234567');
    const prev = async (a: any[]) => JSON.stringify(await as(() => core.review(conv, randomUUID(), a)));
    expect(await prev([{ kind: 'customer.remove', targetId: c.id }])).toContain('לצמיתות');
    await run([{ kind: 'customer.remove', targetId: c.id }]);
    expect((await one('SELECT count(*)::int n FROM customer WHERE id=$1', [c.id])).n).toBe(0);
    await run([{ kind: 'customer.create', input: { name: 'לקוח ב' } }]);
    const d = await one(`SELECT id FROM customer WHERE name='לקוח ב'`);
    await run([{ kind: 'payment.customer', input: { seasonId: s1, customerId: d.id, method: 'cash', amount: 25, paidAt: Date.now() } }]);
    expect(await prev([{ kind: 'customer.remove', targetId: d.id }])).not.toContain('לצמיתות');
    await run([{ kind: 'customer.remove', targetId: d.id }]);
    expect((await one('SELECT "archivedAt" FROM customer WHERE id=$1', [d.id])).archivedAt).not.toBeNull();
    await run([{ kind: 'customer.restore', targetId: d.id }]);
    expect((await one('SELECT "archivedAt" FROM customer WHERE id=$1', [d.id])).archivedAt).toBeNull();
  });
  it('supplier.create/update/remove(unused: hard delete)/remove(history: archive)/restore', async () => {
    await run([{ kind: 'supplier.create', input: { name: 'ספק א' } }]);
    const s = await one(`SELECT id FROM supplier WHERE name='ספק א'`);
    await run([{ kind: 'supplier.update', targetId: s.id, input: { phone: '052-7654321' } }]);
    expect((await one('SELECT phone FROM supplier WHERE id=$1', [s.id])).phone).toBe('052-7654321');
    expect(JSON.stringify(await as(() => core.review(conv, randomUUID(), [{ kind: 'supplier.remove', targetId: s.id }])))).toContain('לצמיתות');
    await run([{ kind: 'supplier.remove', targetId: s.id }]);
    expect((await one('SELECT count(*)::int n FROM supplier WHERE id=$1', [s.id])).n).toBe(0);
    await run([{ kind: 'supplier.remove', targetId: sup1 }]);
    expect((await one('SELECT "archivedAt" FROM supplier WHERE id=$1', [sup1])).archivedAt).not.toBeNull();
    await run([{ kind: 'supplier.restore', targetId: sup1 }]);
    expect((await one('SELECT "archivedAt" FROM supplier WHERE id=$1', [sup1])).archivedAt).toBeNull();
  });
  it('product.create/update/remove(unused: hard delete)/remove(history: archive)/restore', async () => {
    await run([{ kind: 'product.create', input: { seasonId: s1, supplierId: sup1, name: 'מוצר א', basePrice: 12 } }]);
    const p = await one(`SELECT id,"basePrice" FROM product WHERE name='מוצר א'`); expect(Number(p.basePrice)).toBe(12);
    await run([{ kind: 'product.update', targetId: p.id, input: { basePrice: 13 } }]);
    expect(Number((await one('SELECT "basePrice" FROM product WHERE id=$1', [p.id])).basePrice)).toBe(13);
    expect(JSON.stringify(await as(() => core.review(conv, randomUUID(), [{ kind: 'product.remove', targetId: p.id }])))).toContain('לצמיתות');
    await run([{ kind: 'product.remove', targetId: p.id }]);
    expect((await one('SELECT count(*)::int n FROM product WHERE id=$1', [p.id])).n).toBe(0);
    await run([{ kind: 'product.remove', targetId: prod0 }]);
    expect((await one('SELECT "archivedAt" FROM product WHERE id=$1', [prod0])).archivedAt).not.toBeNull();
    await run([{ kind: 'product.restore', targetId: prod0 }]);
    expect((await one('SELECT "archivedAt" FROM product WHERE id=$1', [prod0])).archivedAt).toBeNull();
  });
  it('sale.create and the order lifecycle persist the expected rows', async () => {
    await run([{ kind: 'customer.create', input: { name: 'לקוח מכירות' } }]); const cu = (await one(`SELECT id FROM customer WHERE name='לקוח מכירות'`)).id;
    await run([{ kind: 'sale.create', input: { seasonId: s1, customerId: cu, mode: 'on_spot', lines: [{ boxId: boxes[0] }] } }]);
    expect((await one(`SELECT mode,"customerId" FROM sale WHERE "boxId"=$1`, [boxes[0]]))).toMatchObject({ mode: 'on_spot', customerId: cu });
    await run([{ kind: 'order.create', input: { seasonId: s1, customerId: cu, mode: 'pre_order', status: 'active', lines: [{ boxId: boxes[1] }] } }]);
    const o = await one(`SELECT id,status,revision FROM sale WHERE "boxId"=$1`, [boxes[1]]); expect(o.status).toBe('active');
    await run([{ kind: 'order.update', targetId: o.id, input: { seasonId: s1, customerId: cu, mode: 'pre_order', status: 'active', lines: [{ boxId: boxes[2] }], expectedRevision: Number(o.revision) } }]);
    expect((await one('SELECT count(*)::int n FROM sale WHERE "boxId"=$1', [boxes[1]])).n).toBe(0);
    const o2 = await one(`SELECT id,revision FROM sale WHERE "boxId"=$1`, [boxes[2]]); expect(Number(o2.revision)).toBeGreaterThan(Number(o.revision));
    await run([{ kind: 'order.pickup', targetId: o2.id }]);
    expect((await one('SELECT "pickedUp" FROM sale WHERE id=$1', [o2.id])).pickedUp).toBe(true);
    await run([{ kind: 'order.create', input: { seasonId: s1, customerId: cu, mode: 'pre_order', status: 'draft', lines: [{ boxId: boxes[3] }] } }]);
    const d = await one(`SELECT id,status FROM sale WHERE "boxId"=$1`, [boxes[3]]); expect(d.status).toBe('draft');
    await run([{ kind: 'order.activate', targetId: d.id }]);
    expect((await one('SELECT status FROM sale WHERE id=$1', [d.id])).status).toBe('active');
    const before = (await one('SELECT count(*)::int n FROM cancelled_order')).n;
    await run([{ kind: 'order.cancel', targetId: d.id }]);
    expect((await one('SELECT count(*)::int n FROM sale WHERE id=$1', [d.id])).n).toBe(0);
    expect((await one('SELECT count(*)::int n FROM cancelled_order')).n).toBe(before + 1);
  });
  it('purchase.create/update/activate/remove: hard delete of a draft has no restore path', async () => {
    await run([{ kind: 'purchase.create', input: { seasonId: s1, supplierId: sup1, type: 'regular', status: 'draft', lines: [{ productId: prod0, boxCount: 2, itemsPerBox: 10, unitCost: 5 }] } }]);
    const p = await one(`SELECT id,status,revision FROM purchase WHERE "userId"=11 ORDER BY id DESC LIMIT 1`); expect(p.status).toBe('draft');
    await run([{ kind: 'purchase.update', targetId: p.id, input: { seasonId: s1, supplierId: sup1, type: 'regular', status: 'draft', lines: [{ productId: prod0, boxCount: 3, itemsPerBox: 10, unitCost: 5 }], expectedRevision: Number(p.revision) } }]);
    expect((await one('SELECT "boxCount" FROM purchase_line WHERE "purchaseId"=$1', [p.id])).boxCount).toBe(3);
    await run([{ kind: 'purchase.activate', targetId: p.id }]);
    expect((await one('SELECT status FROM purchase WHERE id=$1', [p.id])).status).toBe('active');
    await run([{ kind: 'purchase.create', input: { seasonId: s1, supplierId: sup1, type: 'regular', status: 'draft', lines: [{ productId: prod0, boxCount: 1, itemsPerBox: 10, unitCost: 4 }] } }]);
    const d = await one(`SELECT id FROM purchase WHERE status='draft' ORDER BY id DESC LIMIT 1`);
    expect(JSON.stringify(await as(() => core.review(conv, randomUUID(), [{ kind: 'purchase.remove', targetId: d.id }])))).toContain('לצמיתות');
    await run([{ kind: 'purchase.remove', targetId: d.id }]);
    expect((await one('SELECT count(*)::int n FROM purchase WHERE id=$1', [d.id])).n).toBe(0);
    await expect(as(() => core.review(conv, randomUUID(), [{ kind: 'purchase.activate', targetId: d.id }]))).rejects.toThrow();
  });
  it('payment.customer, payment.supplier and check.redeem persist amounts, direction and redemption', async () => {
    const cu = (await one(`SELECT id FROM customer WHERE name='לקוח מכירות'`)).id; const now = Date.now();
    await run([{ kind: 'payment.customer', input: { seasonId: s1, customerId: cu, method: 'cash', amount: 50, paidAt: now } }]);
    expect(await one(`SELECT direction,amount::float a FROM payment WHERE "customerId"=$1 AND amount=50`, [cu])).toMatchObject({ direction: 'from_customer', a: 50 });
    await run([{ kind: 'payment.supplier', input: { seasonId: s1, supplierId: sup1, method: 'cash', amount: 30, paidAt: now } }]);
    expect(await one(`SELECT direction,amount::float a FROM payment WHERE "supplierId"=$1 AND amount=30`, [sup1])).toMatchObject({ direction: 'to_supplier', a: 30 });
    await run([{ kind: 'payment.customer', input: { seasonId: s1, customerId: cu, method: 'check', amount: 70, paidAt: now, dueDate: now + 86400000 } }]);
    const ck = await one(`SELECT id,"redeemedAt" FROM payment WHERE "customerId"=$1 AND amount=70`, [cu]); expect(ck.redeemedAt).toBeNull();
    await run([{ kind: 'check.redeem', targetId: ck.id }]);
    expect((await one('SELECT "redeemedAt" FROM payment WHERE id=$1', [ck.id])).redeemedAt).not.toBeNull();
  });
  it('season.close marks the chosen boxes closed', async () => {
    const free = (await q(`SELECT b.id FROM box b WHERE b."userId"=11 AND b."seasonId"=$1 AND b."closedAs" IS NULL AND NOT EXISTS (SELECT 1 FROM sale s WHERE s."boxId"=b.id) ORDER BY b.id`, [s1])).map((r: any) => r.id);
    expect(free.length).toBeGreaterThan(0);
    const b0 = await one('SELECT "seasonId","itemCount" FROM box WHERE id=$1', [free[0]]);
    const seasons0 = (await one('SELECT count(*)::int n FROM season WHERE "userId"=11')).n;
    const pre = JSON.stringify(await as(() => core.review(conv, randomUUID(), [{ kind: 'season.close', input: { seasonId: s1, boxIds: [free[0]] } }])));
    expect((await one('SELECT "seasonId" FROM box WHERE id=$1', [free[0]])).seasonId).toBe(b0.seasonId); // preview writes nothing
    expect(pre).toContain('תיווצר עונה חדשה לא פעילה'); expect(pre).toContain('ולא ניתן לבטל'); expect(pre).toContain('"createsNextSeason":true');
    await run([{ kind: 'season.close', input: { seasonId: s1, boxIds: [free[0]] } }]);
    const b1 = await one('SELECT "seasonId","itemCount","closedAs" FROM box WHERE id=$1', [free[0]]);
    // service semantics (Closing.servise approve): a kept box is carried to the next season (closedAs stays null), spoiled/discarded boxes get closedAs
    expect(b1.itemCount).toBe(b0.itemCount); expect(b1.closedAs).toBeNull(); expect(b1.seasonId).not.toBe(b0.seasonId);
    const next = await one('SELECT year,active FROM season WHERE id=$1 AND "userId"=11', [b1.seasonId]);
    expect(next.active).toBe(false); expect(next.year).toBe(2027);
    expect((await one('SELECT count(*)::int n FROM season WHERE "userId"=11')).n).toBe(seasons0 + 1);
  });
  it('season.close: every chosen box follows the app rule (keep/spoil/discard), preview shows the actions, loss and next season; unchosen boxes unchanged', async () => {
    const open = (await q(`SELECT b.id,b."seasonId",b."itemCount",b."closedAs",gr.type,gr."unitCost"::float uc,pr."carryOver" FROM box b JOIN goods_receipt gr ON gr.id=b."goodsReceiptId" JOIN product pr ON pr.id=b."productId" WHERE b."userId"=11 AND b."seasonId"=$1 AND b."closedAs" IS NULL AND NOT EXISTS (SELECT 1 FROM sale s WHERE s."boxId"=b.id) ORDER BY b.id`, [s1]));
    console.log('OPENBOXES', JSON.stringify(open));
    expect(open.length).toBeGreaterThanOrEqual(2);
    const chosen = open.slice(0, open.length - 1), unchosen = open[open.length - 1];
    const r: any = await as(() => core.review(conv, randomUUID(), [{ kind: 'season.close', input: { seasonId: s1, boxIds: chosen.map((b: any) => b.id) } }]));
    const pv = JSON.stringify(r); console.log('CLOSEPREVIEW', pv.slice(0, 900)); expect(pv).not.toContain('תיווצר עונה חדשה'); expect(pv).toContain('"createsNextSeason":false');
    await as(() => core.commit(r.confirmationId ?? r.id, r.fingerprint));
    for (const b of chosen) {
      const a = await one('SELECT "seasonId","closedAs" FROM box WHERE id=$1', [b.id]);
      if (b.type === 'consignment') expect(a.closedAs).not.toBeNull();
      else if (b.carryOver) { expect(a.closedAs).toBeNull(); expect(a.seasonId).not.toBe(b.seasonId); }
      else expect(a.closedAs).not.toBeNull();
      console.log('CLOSEBOX', b.id, b.type, b.carryOver, JSON.stringify(a));
    }
    expect(await one('SELECT "seasonId","closedAs" FROM box WHERE id=$1', [unchosen.id])).toMatchObject({ seasonId: unchosen.seasonId, closedAs: null });
  });
  it('season.close SPOIL path: regular receipt + non-carry-over product -> closedAs spoiled, loss = items x unit cost in preview and result', async () => {
    const o = await (async () => {
      const su = (await one(`INSERT INTO supplier("userId",name) VALUES(11,'ספק קלקול') RETURNING id`)).id;
      const cat = (await one('SELECT "categoryId" FROM season WHERE id=$1', [s1])).categoryId;
      const pr = (await one(`INSERT INTO product("userId","categoryId","supplierId",name,"basePrice","carryOver") VALUES(11,$1,$2,'מוצר קלקול',5,false) RETURNING id`, [cat, su])).id;
      const gr = (await one(`INSERT INTO goods_receipt("userId","seasonId","supplierId",type,"unitCost","receivedAt") VALUES(11,$1,$2,'regular',7,$3) RETURNING id`, [s1, su, Date.now()])).id;
      const bx = (await one(`INSERT INTO box("userId","seasonId","productId","goodsReceiptId","itemCount") VALUES(11,$1,$2,$3,6) RETURNING id`, [s1, pr, gr])).id;
      return { bx };
    })();
    const r: any = await as(() => core.review(conv, randomUUID(), [{ kind: 'season.close', input: { seasonId: s1, boxIds: [o.bx] } }]));
    const d = r.items[0].data; console.log('SPOILPREVIEW', JSON.stringify(d), r.items[0].title);
    expect(d.items[0]).toMatchObject({ boxId: o.bx, action: 'spoil', lossAmount: 42 }); expect(d).toMatchObject({ spoiled: 0 + 1, kept: 0, discarded: 0, spoilageLoss: 42, createsNextSeason: false });
    expect(r.items[0].title).not.toContain('תיווצר'); expect(r.items[0].title).toBe('סגירת מלאי עונה. הפעולה לכל קרטון נקבעת לפי כללי האפליקציה ולא ניתן לבטל');
    expect((await one('SELECT "closedAs" FROM box WHERE id=$1', [o.bx])).closedAs).toBeNull();
    await as(() => core.commit(r.confirmationId, r.fingerprint));
    expect(await one('SELECT "closedAs","seasonId" FROM box WHERE id=$1', [o.bx])).toMatchObject({ closedAs: 'spoiled', seasonId: s1 });
  });
  it('supplier settlement and season summary via the real services; SPOIL loss reaches the summary; destination stock after KEEP', async () => {
    const su = (await one(`INSERT INTO supplier("userId",name) VALUES(11,'ספק דוח') RETURNING id`)).id;
    const cat = (await one('SELECT "categoryId" FROM season WHERE id=$1', [s1])).categoryId;
    const prSpoil = (await one(`INSERT INTO product("userId","categoryId","supplierId",name,"basePrice","carryOver") VALUES(11,$1,$2,'דוח קלקול',5,false) RETURNING id`, [cat, su])).id;
    const prKeep = (await one(`INSERT INTO product("userId","categoryId","supplierId",name,"basePrice","carryOver") VALUES(11,$1,$2,'דוח שמירה',5,true) RETURNING id`, [cat, su])).id;
    const grReg = (await one(`INSERT INTO goods_receipt("userId","seasonId","supplierId",type,"unitCost","receivedAt") VALUES(11,$1,$2,'regular',7,$3) RETURNING id`, [s1, su, Date.now()])).id;
    const grCons = (await one(`INSERT INTO goods_receipt("userId","seasonId","supplierId",type,"consignmentPercent","receivedAt") VALUES(11,$1,$2,'consignment',25,$3) RETURNING id`, [s1, su, Date.now()])).id;
    const bSpoil = (await one(`INSERT INTO box("userId","seasonId","productId","goodsReceiptId","itemCount") VALUES(11,$1,$2,$3,6) RETURNING id`, [s1, prSpoil, grReg])).id;
    const bKeep = (await one(`INSERT INTO box("userId","seasonId","productId","goodsReceiptId","itemCount") VALUES(11,$1,$2,$3,10) RETURNING id`, [s1, prKeep, grReg])).id;
    const bCons = (await one(`INSERT INTO box("userId","seasonId","productId","goodsReceiptId","itemCount") VALUES(11,$1,$2,$3,4) RETURNING id`, [s1, prSpoil, grCons])).id;
    const cu = (await one(`INSERT INTO customer("userId",name) VALUES(11,'לקוח דוח') RETURNING id`)).id;
    const sup = new SupplierService(new SupplierDal(ds.getRepository(SupplierEntity), ds.getRepository(SaleEntity), ds.getRepository(PaymentEntity), ds.getRepository(BoxEntity), ds.getRepository(ProductEntity), ds.getRepository(GoodsReceiptEntity), ds.getRepository(PurchaseEntity)));
    const sum = new SummaryService(new SummaryDal(ds.getRepository(SaleEntity), ds.getRepository(BoxEntity), ds.getRepository(ExpenseEntity), ds.getRepository(SeasonEntity)));
    const settle = async () => (await as(() => sup.settlements())).find((x: any) => x.supplierId === su)!;
    // regular cost: (6+10 items) x 7 = 112 ; consignment sale: 4 items x 5 = 20, owed 25% = 5
    await run([{ kind: 'sale.create', input: { seasonId: s1, customerId: cu, mode: 'on_spot', lines: [{ boxId: bCons }] } }]);
    await run([{ kind: 'payment.supplier', input: { seasonId: s1, supplierId: su, method: 'cash', amount: 12, paidAt: Date.now() } }]);
    const st = await settle(); console.log('SETTLEMENT', JSON.stringify(st));
    expect(st).toMatchObject({ soldAmount: 20, regularPurchaseAmount: 112, consignmentOwedAmount: 5, owedAmount: 117, paidAmount: 12, balance: 105, profit: 15 });
    const before = await as(() => sum.get(s1)); console.log('SUMMARY_BEFORE', JSON.stringify(before));
    const r: any = await as(() => core.review(conv, randomUUID(), [{ kind: 'season.close', input: { seasonId: s1, boxIds: [bSpoil, bKeep] } }]));
    expect(r.items[0].data).toMatchObject({ spoiled: 1, kept: 1, spoilageLoss: 42 });
    await as(() => core.commit(r.confirmationId, r.fingerprint));
    const after = await as(() => sum.get(s1)); console.log('SUMMARY_AFTER', JSON.stringify(after));
    expect(after.spoilageLoss - before.spoilageLoss).toBe(42);
    expect(await settle()).toMatchObject({ regularPurchaseAmount: 112, balance: 105 }); // closing does not change what the supplier is owed
    const dest = await one('SELECT "seasonId" FROM box WHERE id=$1', [bKeep]);
    expect(dest.seasonId).not.toBe(s1);
    expect(await one('SELECT "closedAs","seasonId","itemCount" FROM box WHERE id=$1', [bSpoil])).toMatchObject({ closedAs: 'spoiled', seasonId: s1, itemCount: 6 });
    expect((await q('SELECT id FROM box WHERE "productId"=$1 AND "seasonId"=$2 AND "closedAs" IS NULL', [prKeep, dest.seasonId])).length).toBe(1);
    expect((await q('SELECT id FROM box WHERE "productId"=$1 AND "seasonId"=$2', [prKeep, s1])).length).toBe(0);
  });
  it('ACTUAL service preview titles (the strings the render spec injects) for delete vs archive', async () => {
    const title = async (a: any) => ((await as(() => core.review(conv, randomUUID(), [a]))) as any).items[0].title as string;
    const su = (await one(`INSERT INTO supplier("userId",name) VALUES(11,'ספק כותרת') RETURNING id`)).id;
    const cat = (await one('SELECT "categoryId" FROM season WHERE id=$1', [s1])).categoryId;
    const pr = (await one(`INSERT INTO product("userId","categoryId","supplierId",name,"basePrice") VALUES(11,$1,$2,'מוצר כותרת',5) RETURNING id`, [cat, su])).id;
    const cu = (await one(`INSERT INTO customer("userId",name) VALUES(11,'לקוח כותרת') RETURNING id`)).id;
    const pu = (await one(`INSERT INTO purchase("userId","seasonId","supplierId",type,status) VALUES(11,$1,$2,'regular','draft') RETURNING id`, [s1, su])).id;
    const t = [await title({ kind: 'customer.remove', targetId: cu }), await title({ kind: 'product.remove', targetId: pr }), await title({ kind: 'purchase.remove', targetId: pu }), await title({ kind: 'supplier.remove', targetId: su })];
    console.log('TITLES', JSON.stringify(t));
    expect(t[0]).toBe('הלקוח לקוח כותרת יימחק לצמיתות, לא ניתן לשחזר'); expect(t[1]).toBe('המוצר מוצר כותרת יימחק לצמיתות, לא ניתן לשחזר'); expect(t[2]).toBe('מחיקת רכישה לצמיתות, לא ניתן לשחזר');
    // supplier now has a product + purchase -> archive wording, never "permanent"
    expect(t[3]).toContain('יועבר לארכיון'); expect(t[3]).not.toContain('לצמיתות');
    await q('INSERT INTO sale("userId","seasonId","customerId","boxId",mode,status,quantity,"createdAt") SELECT 11,$1,$2,(SELECT id FROM box WHERE "userId"=11 AND "seasonId"=$1 AND id NOT IN (SELECT "boxId" FROM sale) ORDER BY id LIMIT 1),$3,$4,1,$5', [s1, cu, 'pre_order', 'active', Date.now()]);
    const ta = await title({ kind: 'customer.remove', targetId: cu }); console.log('TITLE_ARCHIVE', ta); expect(ta).toContain('יועבר לארכיון'); expect(ta).not.toContain('לצמיתות');
  });
  it('ISOLATED season summary arithmetic: own empty season, hand-computed expected values', async () => {
    const cat = (await one(`INSERT INTO product_category("userId",name) VALUES(11,'קטגוריית סיכום') RETURNING id`)).id;
    const se = (await one(`INSERT INTO season("userId","categoryId",year,name,"startDate","endDate",active) VALUES(11,$1,2030,'עונת סיכום',$2,$3,false) RETURNING id`, [cat, Date.UTC(2030, 0, 1), Date.UTC(2030, 5, 1)])).id;
    const su = (await one(`INSERT INTO supplier("userId",name) VALUES(11,'ספק סיכום') RETURNING id`)).id;
    const pr = (await one(`INSERT INTO product("userId","categoryId","supplierId",name,"basePrice") VALUES(11,$1,$2,'מוצר סיכום',10) RETURNING id`, [cat, su])).id;
    const cu = (await one(`INSERT INTO customer("userId",name) VALUES(11,'לקוח סיכום') RETURNING id`)).id;
    const grR = (await one(`INSERT INTO goods_receipt("userId","seasonId","supplierId",type,"unitCost","receivedAt") VALUES(11,$1,$2,'regular',4,$3) RETURNING id`, [se, su, Date.now()])).id;
    const grC = (await one(`INSERT INTO goods_receipt("userId","seasonId","supplierId",type,"consignmentPercent","receivedAt") VALUES(11,$1,$2,'consignment',20,$3) RETURNING id`, [se, su, Date.now()])).id;
    const bR = (await one(`INSERT INTO box("userId","seasonId","productId","goodsReceiptId","itemCount") VALUES(11,$1,$2,$3,5) RETURNING id`, [se, pr, grR])).id;
    const bC = (await one(`INSERT INTO box("userId","seasonId","productId","goodsReceiptId","itemCount") VALUES(11,$1,$2,$3,3) RETURNING id`, [se, pr, grC])).id;
    const sum = new SummaryService(new SummaryDal(ds.getRepository(SaleEntity), ds.getRepository(BoxEntity), ds.getRepository(ExpenseEntity), ds.getRepository(SeasonEntity)));
    const empty = await as(() => sum.get(se)); expect(empty).toMatchObject({ revenue: 0, goodsCost: 20, consignmentOwed: 0, profit: -20, spoilageLoss: 0, paymentsReceived: 0, paymentsDelivered: 0 }); // received regular stock costs 5x4=20 even before any sale; consignment costs nothing until sold
    await run([{ kind: 'sale.create', input: { seasonId: se, customerId: cu, mode: 'on_spot', lines: [{ boxId: bR }, { boxId: bC }] } }]);
    await run([{ kind: 'payment.customer', input: { seasonId: se, customerId: cu, method: 'cash', amount: 40, paidAt: Date.now() } }]);
    await run([{ kind: 'payment.supplier', input: { seasonId: se, supplierId: su, method: 'cash', amount: 10, paidAt: Date.now() } }]);
    const got = await as(() => sum.get(se)); console.log('ISOLATED_SUMMARY', JSON.stringify(got));
    // revenue 5x10 + 3x10 = 80 ; regular goods cost 5x4 = 20 ; consignment owed 20% x 30 = 6 ; profit 80-20-6 = 54
    expect(got).toMatchObject({ revenue: 80, goodsCost: 20, consignmentOwed: 6, expenses: 0, profit: 54, paymentsReceived: 40, paymentsDelivered: 10, spoilageLoss: 0 });
  });
  describe('negatives', () => {
    it('preview writes nothing', async () => { const n = (await one('SELECT count(*)::int n FROM customer')).n; await as(() => core.review(conv, randomUUID(), [{ kind: 'customer.create', input: { name: 'רק תצוגה' } }])); expect((await one('SELECT count(*)::int n FROM customer')).n).toBe(n); });
    it('invalid input (bad phone, negative amount, dueDate on cash) rejected at review, no row', async () => {
      await expect(as(() => core.review(conv, randomUUID(), [{ kind: 'customer.create', input: { name: 'לקוח לא תקין', phone: 'abc' } }]))).rejects.toThrow();
      await expect(as(() => core.review(conv, randomUUID(), [{ kind: 'payment.customer', input: { seasonId: s1, customerId: 1, method: 'cash', amount: -5, paidAt: Date.now() } }]))).rejects.toThrow();
      await expect(as(() => core.review(conv, randomUUID(), [{ kind: 'payment.customer', input: { seasonId: s1, customerId: 1, method: 'cash', amount: 5, paidAt: Date.now(), dueDate: Date.now() } }]))).rejects.toThrow();
      expect((await one(`SELECT count(*)::int n FROM customer WHERE name='לקוח לא תקין'`)).n).toBe(0);
    });
    it('double confirm commits once', async () => {
      const r: any = await as(() => core.review(conv, randomUUID(), [{ kind: 'customer.create', input: { name: 'פעמיים' } }]));
      await as(() => core.commit(r.confirmationId ?? r.id, r.fingerprint));
      await as(() => core.commit(r.confirmationId ?? r.id, r.fingerprint)).catch(() => undefined);
      expect((await one(`SELECT count(*)::int n FROM customer WHERE name='פעמיים'`)).n).toBe(1);
    });
    it('atomic group: valid create + invalid later action persists nothing', async () => {
      await expect(run([{ kind: 'customer.create', input: { name: 'קבוצה שנכשלת' } }, { kind: 'customer.update', targetId: 999999, input: { phone: '050-1234567' } }])).rejects.toThrow();
      expect((await one(`SELECT count(*)::int n FROM customer WHERE name='קבוצה שנכשלת'`)).n).toBe(0);
    });
    it('foreign owner cannot commit or review owner 11 conversation', async () => {
      const r: any = await as(() => core.review(conv, randomUUID(), [{ kind: 'customer.create', input: { name: 'אסור לזר' } }]));
      await expect(runAsUser(12, () => core.commit(r.confirmationId ?? r.id, r.fingerprint))).rejects.toThrow();
      await expect(runAsUser(12, () => core.review(conv, randomUUID(), [{ kind: 'customer.create', input: { name: 'אסור לזר' } }]))).rejects.toThrow();
      expect((await one(`SELECT count(*)::int n FROM customer WHERE name='אסור לזר'`)).n).toBe(0);
    });
    it('stale snapshot: an unrelated owner-11 write between review and commit denies commit', async () => {
      const r: any = await as(() => core.review(conv, randomUUID(), [{ kind: 'customer.create', input: { name: 'מיושן' } }]));
      await q('INSERT INTO customer("userId",name) VALUES(11,$1)', ['שינוי חיצוני']);
      await expect(as(() => core.commit(r.confirmationId ?? r.id, r.fingerprint))).rejects.toThrow();
      expect((await one(`SELECT count(*)::int n FROM customer WHERE name='מיושן'`)).n).toBe(0);
    });
    it('source-kind conversation cannot run raw actions', async () => {
      const [{ id }] = await q('INSERT INTO assistant_conversation("userId",title,"createdAt","updatedAt",kind) VALUES(11,$1,1,1,$2) RETURNING id', ['S', 'order_proposal']);
      await expect(as(() => core.review(id, randomUUID(), [{ kind: 'customer.create', input: { name: 'עוקף' } }]))).rejects.toThrow();
    });
  });
  describe('cross-business isolation: owner 11 acting on owner 12 ids (denied, nothing changes)', () => {
    let f: any; const fp = async () => JSON.stringify({ c: await q('SELECT id,name,phone,"archivedAt" FROM customer ORDER BY id'), s: await q('SELECT id,name,phone,"archivedAt" FROM supplier ORDER BY id'), p: await q('SELECT id,"basePrice","archivedAt" FROM product ORDER BY id'), b: await q('SELECT * FROM box ORDER BY id'), sa: await q('SELECT * FROM sale ORDER BY id'), pay: await q('SELECT * FROM payment ORDER BY id'), pu: await q('SELECT * FROM purchase ORDER BY id'), se: await q('SELECT * FROM season ORDER BY id') });
    beforeAll(async () => {
      await seedFixtures(ds, 12);
      await runAsUser(12, () => null);
      await q('INSERT INTO customer("userId",name) VALUES(12,$1)', ['לקוח זר']);
      const cu = (await one(`SELECT id FROM customer WHERE "userId"=12`)).id;
      const s12 = (await one(`SELECT id FROM season WHERE "userId"=12 ORDER BY id LIMIT 1`)).id;
      const sup12 = (await one(`SELECT id FROM supplier WHERE "userId"=12 ORDER BY id LIMIT 1`)).id;
      const pr12 = (await one(`SELECT id FROM product WHERE "userId"=12 ORDER BY id LIMIT 1`)).id;
      const bx12 = (await one(`SELECT id FROM box WHERE "userId"=12 ORDER BY id LIMIT 1`)).id;
      await q(`INSERT INTO payment("userId","seasonId","customerId",direction,method,amount,"paidAt") VALUES(12,$1,$2,'from_customer','cash',10,$3)`, [s12, cu, Date.now()]);
      await q(`INSERT INTO payment("userId","seasonId","customerId",direction,method,amount,"paidAt","dueDate") VALUES(12,$1,$2,'from_customer','check',20,$3,$3)`, [s12, cu, Date.now()]);
      f = { cu, s12, sup12, pr12, bx12, pay: (await one(`SELECT id FROM payment WHERE "userId"=12 AND method='check'`)).id };
    });
    const cases = (o: any) => [
      ['customer.update', { kind: 'customer.update', targetId: f.cu, input: { phone: '050-1111111' } }],
      ['customer.remove', { kind: 'customer.remove', targetId: f.cu }],
      ['supplier.update', { kind: 'supplier.update', targetId: f.sup12, input: { phone: '050-1111111' } }],
      ['supplier.remove', { kind: 'supplier.remove', targetId: f.sup12 }],
      ['product.update', { kind: 'product.update', targetId: f.pr12, input: { basePrice: 1 } }],
      ['product.remove', { kind: 'product.remove', targetId: f.pr12 }],
      ['check.redeem', { kind: 'check.redeem', targetId: f.pay }],
      ['payment.customer foreign customer+season', { kind: 'payment.customer', input: { seasonId: s1, customerId: f.cu, method: 'cash', amount: 5, paidAt: Date.now() } }],
      ['payment.supplier foreign supplier', { kind: 'payment.supplier', input: { seasonId: s1, supplierId: f.sup12, method: 'cash', amount: 5, paidAt: Date.now() } }],
      ['sale.create foreign box line', { kind: 'sale.create', input: { seasonId: s1, customerId: o.cu, mode: 'on_spot', lines: [{ boxId: f.bx12 }] } }],
      ['product.create foreign supplier', { kind: 'product.create', input: { seasonId: s1, supplierId: f.sup12, name: 'זר', basePrice: 1 } }],
      ['purchase.create foreign supplier + foreign product', { kind: 'purchase.create', input: { seasonId: s1, supplierId: f.sup12, type: 'regular', status: 'draft', lines: [{ productId: f.pr12, boxCount: 1, itemsPerBox: 1, unitCost: 1 }] } }],
      ['purchase.create OWN supplier + foreign product', { kind: 'purchase.create', input: { seasonId: s1, supplierId: o.su, type: 'regular', status: 'draft', lines: [{ productId: f.pr12, boxCount: 1, itemsPerBox: 1, unitCost: 1 }] } }],
      ['season.close foreign season/box', { kind: 'season.close', input: { seasonId: f.s12, boxIds: [f.bx12] } }],
    ] as [string, any][];
    // positive control: the SAME action shape on owner 11's own freshly created ids must succeed; only then does the foreign-id denial prove isolation
    const own = async () => {
      const cu = (await one(`INSERT INTO customer("userId",name) VALUES(11,'בקרה') RETURNING id`)).id;
      const su = (await one(`INSERT INTO supplier("userId",name) VALUES(11,'ספק בקרה') RETURNING id`)).id;
      const cat = (await one('SELECT "categoryId" FROM season WHERE id=$1', [s1])).categoryId;
      const pr = (await one(`INSERT INTO product("userId","categoryId","supplierId",name,"basePrice") VALUES(11,$1,$2,'מוצר בקרה',5) RETURNING id`, [cat, su])).id;
      const pay = (await one(`INSERT INTO payment("userId","seasonId","customerId",direction,method,amount,"paidAt","dueDate") VALUES(11,$1,$2,'from_customer','check',20,$3,$3) RETURNING id`, [s1, cu, Date.now()])).id;
      const gr = (await one(`SELECT id FROM goods_receipt WHERE "userId"=11 AND "seasonId"=$1 ORDER BY id LIMIT 1`, [s1])).id;
      const bx = (await one(`INSERT INTO box("userId","seasonId","productId","goodsReceiptId","itemCount") VALUES(11,$1,$2,$3,5) RETURNING id`, [s1, pr, gr])).id;
      return { cu, su, pr, pay, bx };
    };
    const controls = (o: any): any[] => [
      { kind: 'customer.update', targetId: o.cu, input: { phone: '050-1111111' } },
      { kind: 'customer.remove', targetId: o.cu },
      { kind: 'supplier.update', targetId: o.su, input: { phone: '050-1111111' } },
      { kind: 'supplier.remove', targetId: o.su },
      { kind: 'product.update', targetId: o.pr, input: { basePrice: 1 } },
      { kind: 'product.remove', targetId: o.pr },
      { kind: 'check.redeem', targetId: o.pay },
      { kind: 'payment.customer', input: { seasonId: s1, customerId: o.cu, method: 'cash', amount: 5, paidAt: Date.now() } },
      { kind: 'payment.supplier', input: { seasonId: s1, supplierId: o.su, method: 'cash', amount: 5, paidAt: Date.now() } },
      { kind: 'sale.create', input: { seasonId: s1, customerId: o.cu, mode: 'on_spot', lines: [{ boxId: o.bx }] } },
      { kind: 'product.create', input: { seasonId: s1, supplierId: o.su, name: 'בקרה חדש', basePrice: 1 } },
      { kind: 'purchase.create', input: { seasonId: s1, supplierId: o.su, type: 'regular', status: 'draft', lines: [{ productId: o.pr, boxCount: 1, itemsPerBox: 1, unitCost: 1 }] } },
      { kind: 'purchase.create', input: { seasonId: s1, supplierId: o.su, type: 'regular', status: 'draft', lines: [{ productId: o.pr, boxCount: 2, itemsPerBox: 1, unitCost: 1 }] } },
    ];
    it.each([['customer.update'],['customer.remove'],['supplier.update'],['supplier.remove'],['product.update'],['product.remove'],['check.redeem'],['payment.customer'],['payment.supplier'],['sale.create foreign box'],['product.create foreign supplier'],['purchase.create foreign supplier+product'],['purchase.create own supplier, foreign product']].map((x, n) => [n, x[0]]))('%#: %s: own-id control succeeds, same shape on owner 12 id is denied with nothing changed', async (i: any) => {
      const o = await own();
      await run([controls(o)[i]]); // control must succeed
      const [name, action] = cases(o)[i]; const before = await fp();
      const err: any = await run([action]).then(() => null, (e) => e);
      expect(err).not.toBeNull();
      console.log('ISO', i, name, '->', String(err?.message ?? err).slice(0, 90));
      expect(await fp()).toBe(before);
    });
    it('season.close: foreign season denied (own-season close success is covered by the season.close tests above)', async () => {
      const before = await fp(); const err: any = await run([cases({ cu: 0 })[13][1]]).then(() => null, (e) => e);
      expect(err).not.toBeNull(); console.log('ISO season.close', String(err?.message ?? err).slice(0, 90)); expect(await fp()).toBe(before);
    });

    it('sale.create with OWN box but foreign customer is denied, nothing changes (own box+own customer control succeeds)', async () => {
      const o = await own(); await run([{ kind: 'sale.create', input: { seasonId: s1, customerId: o.cu, mode: 'on_spot', lines: [{ boxId: o.bx }] } }]);
      const o2 = await own(); const before = await fp();
      const err: any = await run([{ kind: 'sale.create', input: { seasonId: s1, customerId: f.cu, mode: 'on_spot', lines: [{ boxId: o2.bx }] } }]).then(() => null, (e) => e);
      expect(err).not.toBeNull(); console.log('ISO3 own box + foreign customer', String(err?.message ?? err).slice(0, 90)); expect(await fp()).toBe(before);
    });
    it.each(['payment.customer', 'payment.supplier', 'sale.create', 'order.create', 'purchase.create'])('own party + FOREIGN season: %s denied (own-season control succeeds first)', async (kind) => {
      const build = (o: any, season: number): any => {
        switch (kind) {
          case 'payment.customer': return { kind, input: { seasonId: season, customerId: o.cu, method: 'cash', amount: 5, paidAt: Date.now() } };
          case 'payment.supplier': return { kind, input: { seasonId: season, supplierId: o.su, method: 'cash', amount: 5, paidAt: Date.now() } };
          case 'sale.create': return { kind, input: { seasonId: season, customerId: o.cu, mode: 'on_spot', lines: [{ boxId: o.bx }] } };
          case 'order.create': return { kind, input: { seasonId: season, customerId: o.cu, mode: 'pre_order', status: 'active', lines: [{ boxId: o.bx }] } };
          default: return { kind, input: { seasonId: season, supplierId: o.su, type: 'regular', status: 'draft', lines: [{ productId: o.pr, boxCount: 1, itemsPerBox: 1, unitCost: 1 }] } };
        }
      };
      await run([build(await own(), s1)]);
      const o = await own(); const before = await fp();
      const err: any = await run([build(o, f.s12)]).then(() => null, (e) => e);
      expect(err).not.toBeNull(); console.log('ISO4', kind, 'own party+foreign season ->', String(err?.message ?? err).slice(0, 90)); expect(await fp()).toBe(before);
    });
    it('stock and money oracles from real queries: sale takes one available box, cancel gives it back, payments sum, purchase activate creates no stock', async () => {
      const o = await own();
      const avail = async () => (await one(`SELECT count(*)::int n FROM box b WHERE b."userId"=11 AND b."productId"=$1 AND b."closedAs" IS NULL AND NOT EXISTS (SELECT 1 FROM sale x WHERE x."boxId"=b.id)`, [o.pr])).n;
      const a0 = await avail(); expect(a0).toBe(1);
      await run([{ kind: 'order.create', input: { seasonId: s1, customerId: o.cu, mode: 'pre_order', status: 'active', lines: [{ boxId: o.bx }] } }]);
      expect(await avail()).toBe(0);
      const sale = await one('SELECT id FROM sale WHERE "boxId"=$1', [o.bx]);
      const c0 = (await one('SELECT count(*)::int n FROM cancelled_order')).n;
      await run([{ kind: 'order.cancel', targetId: sale.id }]);
      expect(await avail()).toBe(1); expect((await one('SELECT count(*)::int n FROM cancelled_order')).n).toBe(c0 + 1);
      const sumFrom = async () => Number((await one(`SELECT COALESCE(sum(amount),0)::float t FROM payment WHERE "customerId"=$1 AND direction='from_customer'`, [o.cu])).t);
      await run([{ kind: 'payment.customer', input: { seasonId: s1, customerId: o.cu, method: 'cash', amount: 40, paidAt: Date.now() } }]);
      await run([{ kind: 'payment.customer', input: { seasonId: s1, customerId: o.cu, method: 'cash', amount: 35.5, paidAt: Date.now() } }]);
      expect(await sumFrom()).toBe(40 + 35.5 + 0 + 20); // +20 = the check inserted by own()
      expect(Number((await one(`SELECT COALESCE(sum(amount),0)::float t FROM payment WHERE "supplierId"=$1`, [o.su])).t)).toBe(0);
      await run([{ kind: 'payment.supplier', input: { seasonId: s1, supplierId: o.su, method: 'cash', amount: 12, paidAt: Date.now() } }]);
      expect(Number((await one(`SELECT sum(amount)::float t FROM payment WHERE "supplierId"=$1 AND direction='to_supplier'`, [o.su])).t)).toBe(12);
      await run([{ kind: 'purchase.create', input: { seasonId: s1, supplierId: o.su, type: 'regular', status: 'draft', lines: [{ productId: o.pr, boxCount: 2, itemsPerBox: 3, unitCost: 4 }] } }]);
      const pu = await one(`SELECT id FROM purchase WHERE "supplierId"=$1`, [o.su]); const boxes0 = (await one('SELECT count(*)::int n FROM box WHERE "userId"=11')).n;
      await run([{ kind: 'purchase.activate', targetId: pu.id }]);
      expect((await one('SELECT count(*)::int n FROM box WHERE "userId"=11')).n).toBe(boxes0);
      expect(await one('SELECT status,"activatedAt" IS NOT NULL a FROM purchase WHERE id=$1', [pu.id])).toMatchObject({ status: 'active', a: true });
      expect((await one('SELECT "arrivedBoxCount" FROM purchase_line WHERE "purchaseId"=$1', [pu.id])).arrivedBoxCount).toBe(0);
    });
    it('stale expectedRevision is rejected for order.update and purchase.update; rows unchanged', async () => {
      const o = await own();
      const sl = await one(`INSERT INTO sale("userId","seasonId","customerId","boxId",mode,status,quantity,"createdAt",revision) VALUES(11,$1,$2,$3,'pre_order','active',1,$4,3) RETURNING id`, [s1, o.cu, o.bx, Date.now()]);
      const nb = (await one(`INSERT INTO box("userId","seasonId","productId","goodsReceiptId","itemCount") SELECT 11,$1,$2,id,5 FROM goods_receipt WHERE "userId"=11 ORDER BY id LIMIT 1 RETURNING id`, [s1, o.pr])).id;
      const upd = (rev: number) => ({ kind: 'order.update', targetId: sl.id, input: { seasonId: s1, customerId: o.cu, mode: 'pre_order', status: 'active', lines: [{ boxId: nb }], expectedRevision: rev } });
      let before = await fp(); const e1: any = await run([upd(2)]).then(() => null, (e) => e);
      expect(e1).not.toBeNull(); console.log('REV order.update stale ->', String(e1?.message ?? e1).slice(0, 90)); expect(await fp()).toBe(before);
      await run([upd(3)]); expect(Number((await one('SELECT revision FROM sale WHERE "boxId"=$1', [nb])).revision)).toBeGreaterThan(3);
      const pid = (await one(`INSERT INTO purchase("userId","seasonId","supplierId",type,status,revision) VALUES(11,$1,$2,'regular','draft',5) RETURNING id`, [s1, o.su])).id;
      await q(`INSERT INTO purchase_line("userId","purchaseId","productId","boxCount","itemsPerBox","unitCost") VALUES(11,$1,$2,1,1,1)`, [pid, o.pr]);
      const pup = (rev: number) => ({ kind: 'purchase.update', targetId: pid, input: { seasonId: s1, supplierId: o.su, type: 'regular', status: 'draft', lines: [{ productId: o.pr, boxCount: 9, itemsPerBox: 1, unitCost: 1 }], expectedRevision: rev } });
      before = await fp(); const e2: any = await run([pup(4)]).then(() => null, (e) => e);
      expect(e2).not.toBeNull(); console.log('REV purchase.update stale ->', String(e2?.message ?? e2).slice(0, 90)); expect(await fp()).toBe(before);
      await run([pup(5)]); expect((await one('SELECT "boxCount" FROM purchase_line WHERE "purchaseId"=$1', [pid])).boxCount).toBe(9);
    });
    it('expired review (expires in the past), tampered fingerprint and superseded review cannot commit', async () => {
      const mkr = async (name: string): Promise<any> => as(() => core.review(conv, randomUUID(), [{ kind: 'customer.create', input: { name } }]));
      const r1 = await mkr('פג תוקף'); expect(r1.expiresAt - Date.now()).toBeLessThanOrEqual(120000); expect(r1.expiresAt - Date.now()).toBeGreaterThan(100000);
      await q('UPDATE assistant_action_review SET expires=1 WHERE id=$1', [r1.confirmationId]);
      await expect(as(() => core.commit(r1.confirmationId, r1.fingerprint))).rejects.toThrow();
      const r2 = await mkr('טביעה שגויה'); await expect(as(() => core.commit(r2.confirmationId, 'f'.repeat(64)))).rejects.toThrow();
      const r3 = await mkr('הוחלף'); const r4 = await mkr('החלפה');
      await expect(as(() => core.commit(r3.confirmationId, r3.fingerprint))).rejects.toThrow();
      expect((await one(`SELECT count(*)::int n FROM customer WHERE name IN ('פג תוקף','טביעה שגויה','הוחלף')`)).n).toBe(0);
      await as(() => core.commit(r4.confirmationId, r4.fingerprint)); expect((await one(`SELECT count(*)::int n FROM customer WHERE name='החלפה'`)).n).toBe(1);
    });
    it('customer balance via the real CustomerService (hand-computed expected: sale = box itemCount 5 x basePrice 5 = 25; cash 3; check 20 redeemed)', async () => {
      const o = await own(); // own(): product basePrice 5, a pending check of 20 for this customer
      const svc = new CustomerService(new CustomerDal(ds.getRepository(CustomerEntity), ds.getRepository(SaleEntity), ds.getRepository(SeasonEntity), ds.getRepository(PaymentEntity)));
      const bal = async () => (await as(() => svc.listWithBalances())).find((c: any) => c.id === o.cu)!;
      expect(await bal()).toMatchObject({ balance: 0, pendingChecks: 20 });
      await run([{ kind: 'order.create', input: { seasonId: s1, customerId: o.cu, mode: 'pre_order', status: 'active', lines: [{ boxId: o.bx }] } }]);
      expect(await bal()).toMatchObject({ balance: 25, pendingChecks: 20 });
      await run([{ kind: 'payment.customer', input: { seasonId: s1, customerId: o.cu, method: 'cash', amount: 3, paidAt: Date.now() } }]);
      expect(await bal()).toMatchObject({ balance: 22, pendingChecks: 20 });
      await run([{ kind: 'check.redeem', targetId: o.pay }]);
      expect(await bal()).toMatchObject({ balance: 2, pendingChecks: 0 });
      const sale = await one('SELECT id FROM sale WHERE "boxId"=$1', [o.bx]); await run([{ kind: 'order.cancel', targetId: sale.id }]);
      expect(await bal()).toMatchObject({ balance: -23, pendingChecks: 0 });
    });
    describe('id-only restore, order and purchase actions: own-id control succeeds, same action on owner 12 id denied', () => {
      const mk = async (u: number) => {
        const season = (await one(`SELECT id,"categoryId" FROM season WHERE "userId"=$1 ORDER BY id LIMIT 1`, [u]));
        const cu = (await one(`INSERT INTO customer("userId",name) VALUES($1,'ל') RETURNING id`, [u])).id;
        const su = (await one(`INSERT INTO supplier("userId",name) VALUES($1,'ס') RETURNING id`, [u])).id;
        const pr = (await one(`INSERT INTO product("userId","categoryId","supplierId",name,"basePrice") VALUES($1,$2,$3,'מ',5) RETURNING id`, [u, season.categoryId, su])).id;
        const gr = (await one(`SELECT id FROM goods_receipt WHERE "userId"=$1 ORDER BY id LIMIT 1`, [u])).id;
        const sale = async (status: string) => {
          const bx = (await one(`INSERT INTO box("userId","seasonId","productId","goodsReceiptId","itemCount") VALUES($1,$2,$3,$4,5) RETURNING id`, [u, season.id, pr, gr])).id;
          return (await one(`INSERT INTO sale("userId","seasonId","customerId","boxId",mode,status,quantity,"createdAt") VALUES($1,$2,$3,$4,'pre_order',$5,1,$6) RETURNING id,revision`, [u, season.id, cu, bx, status, Date.now()]));
        };
        const arch = Date.now();
        const acu = (await one(`INSERT INTO customer("userId",name,"archivedAt") VALUES($1,'מארכב',$2) RETURNING id`, [u, arch])).id;
        const asu = (await one(`INSERT INTO supplier("userId",name,"archivedAt") VALUES($1,'מארכב',$2) RETURNING id`, [u, arch])).id;
        const apr = (await one(`INSERT INTO product("userId","categoryId","supplierId",name,"basePrice","archivedAt") VALUES($1,$2,$3,'מארכב',5,$4) RETURNING id`, [u, season.categoryId, su, arch])).id;
        const pur = async () => { const id = (await one(`INSERT INTO purchase("userId","seasonId","supplierId",type,status) VALUES($1,$2,$3,'regular','draft') RETURNING id`, [u, season.id, su])).id; await q(`INSERT INTO purchase_line("userId","purchaseId","productId","boxCount","itemsPerBox","unitCost") VALUES($1,$2,$3,1,1,1)`, [u, id, pr]); return id; };
        return { season: season.id, cu, su, pr, acu, asu, apr, sale, pur };
      };
      it.each(['customer.restore', 'supplier.restore', 'product.restore', 'order.activate', 'order.cancel', 'order.pickup', 'order.update', 'purchase.activate', 'purchase.remove', 'purchase.update'])('%s', async (kind) => {
        const mine = await mk(11), theirs = await mk(12);
        const build = async (o: any): Promise<any> => {
          switch (kind) {
            case 'customer.restore': return { kind, targetId: o.acu };
            case 'supplier.restore': return { kind, targetId: o.asu };
            case 'product.restore': return { kind, targetId: o.apr };
            case 'order.activate': return { kind, targetId: (await o.sale('draft')).id };
            case 'order.cancel': return { kind, targetId: (await o.sale('active')).id };
            case 'order.pickup': return { kind, targetId: (await o.sale('active')).id };
            case 'order.update': { const sl = await o.sale('active'); const nb = (await one(`INSERT INTO box("userId","seasonId","productId","goodsReceiptId","itemCount") SELECT 11,$1,$2,id,5 FROM goods_receipt WHERE "userId"=11 ORDER BY id LIMIT 1 RETURNING id`, [mine.season, mine.pr])).id; return { kind, targetId: sl.id, input: { seasonId: mine.season, customerId: mine.cu, mode: 'pre_order', status: 'active', lines: [{ boxId: nb }], expectedRevision: Number(sl.revision) } }; }
            case 'purchase.activate': return { kind, targetId: await o.pur() };
            case 'purchase.remove': return { kind, targetId: await o.pur() };
            default: { const id = await o.pur(); return { kind, targetId: id, input: { seasonId: mine.season, supplierId: mine.su, type: 'regular', status: 'draft', lines: [{ productId: mine.pr, boxCount: 2, itemsPerBox: 1, unitCost: 1 }], expectedRevision: 0 } }; }
          }
        };
        await run([await build(mine)]); // control succeeds
        const foreign = await build(theirs); const before = await fp();
        const err: any = await run([foreign]).then(() => null, (e) => e);
        expect(err).not.toBeNull(); console.log('ISO2', kind, '->', String(err?.message ?? err).slice(0, 90));
        expect(await fp()).toBe(before);
      });
    });
  });
});
