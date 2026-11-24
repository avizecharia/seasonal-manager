import { BusinessActionCandidateResolver } from '../Assistant/Actions/AssistantAction.business-resolver';
import { BusinessActionAdapter } from '../Assistant/Actions/BusinessAction.adapter';
import { DataSource } from 'typeorm';
import { Client } from 'pg';
import { GoodsType, OrderStatus, PaymentMethod, PurchaseStatus, SaleMode } from '@seasonal-manager/shared-types';
import { buildDataSourceOptions } from '../database/data-source';
import { runAsUser } from '../Shared/Tenant/Tenant.helpers';
import { seedFixtures } from './fixtures';
import { BoxEntity, CustomerEntity, PaymentEntity, ProductEntity, PurchaseEntity, PurchaseLineEntity, SaleEntity, SeasonEntity, SupplierEntity } from '../entities/entities';
import { SaleService } from '../Transactions/Sale/Service/Sale.servise';
import { PurchaseService } from '../Transactions/Purchase/Service/Purchase.servise';
import { PaymentService } from '../Payment/Service/Payment.servise';
import { ClosingService } from '../Closing/Service/Closing.servise';

const url = process.env['DATABASE_URL'];
(url ? describe : describe.skip)('business actions share the caller transaction', () => {
  const schema = `business_scope_${Date.now()}`;
  let ds: DataSource;
  let season: SeasonEntity, supplier: SupplierEntity, product: ProductEntity, customer: CustomerEntity, box: BoxEntity;
  const owner = <T>(work: () => Promise<T>) => runAsUser(1, work);
  const abort = new Error('synthetic_later_action_failure');
  beforeAll(async () => {
    const c = new Client({ connectionString: url }); await c.connect(); await c.query(`CREATE SCHEMA "${schema}"`); await c.end();
    ds = new DataSource(buildDataSourceOptions({ ...process.env, DB_SCHEMA: schema })); await ds.initialize();
    await seedFixtures(ds, 1);
    await owner(async () => {
      season = (await ds.manager.find(SeasonEntity, { order: { id: 'ASC' } }))[0];
      supplier = (await ds.manager.find(SupplierEntity, { order: { id: 'ASC' } }))[0];
      product = (await ds.manager.find(ProductEntity, { where: { supplierId: supplier.id }, order: { id: 'ASC' } }))[0];
      box = (await ds.manager.find(BoxEntity, { where: { productId: product.id } }))[0];
      customer = await ds.manager.save(CustomerEntity, { name: 'Synthetic scope customer', userId: 1 });
    });
  }, 60000);
  afterAll(async () => {
    await ds?.destroy();
    const c = new Client({ connectionString: url }); await c.connect(); await c.query(`DROP SCHEMA "${schema}" CASCADE`); await c.end();
  });
  const paymentInput = () => ({ seasonId: season.id, customerId: customer.id, method: PaymentMethod.Cash, amount: 25, paidAt: 1700000000000 });
  const purchaseInput = () => ({ seasonId: season.id, supplierId: supplier.id, type: GoodsType.Regular, status: PurchaseStatus.Draft, lines: [{ productId: product.id, boxCount: 2, itemsPerBox: 7, boxPrice: 100 }] });

  it('rejects every scoped entry point outside an active transaction', async () => {
    for (const service of [SaleService, PurchaseService, PaymentService, ClosingService]) expect(() => service.inTransaction(ds.manager)).toThrow('active_transaction_required');
  });

  it('rolls back purchase creation and both payment directions when a later action fails', async () => owner(async () => {
    const before = await Promise.all([ds.manager.count(PurchaseEntity), ds.manager.count(PurchaseLineEntity), ds.manager.count(PaymentEntity)]);
    await expect(ds.transaction(async m => {
      const p = await PurchaseService.inTransaction(m).create(purchaseInput());
      expect(p.lines).toHaveLength(1); // The reload must see the uncommitted insert.
      expect(p.lines[0].boxPrice).toBe(100);
      await PaymentService.inTransaction(m).create(paymentInput());
      await PaymentService.inTransaction(m).createSupplierPayment({ seasonId: season.id, supplierId: supplier.id, method: PaymentMethod.Cash, amount: 31, paidAt: 1700000000000 });
      throw abort;
    })).rejects.toBe(abort);
    expect(await Promise.all([ds.manager.count(PurchaseEntity), ds.manager.count(PurchaseLineEntity), ds.manager.count(PaymentEntity)])).toEqual(before);
  }));

  it('updates and removes an uncommitted purchase and rolls the whole group back', async () => owner(async () => {
    const before = await ds.manager.count(PurchaseEntity);
    await expect(ds.transaction(async m => {
      const service = PurchaseService.inTransaction(m);
      const p = await service.create(purchaseInput());
      const edited = await service.update(p.id, { ...purchaseInput(), expectedRevision: p.revision, status: PurchaseStatus.Active, lines: [{ ...purchaseInput().lines[0], boxPrice: 120 }] });
      expect(edited.lines[0].boxPrice).toBe(120);
      expect(edited.status).toBe(PurchaseStatus.Active);
      await service.remove(p.id);
      expect(await m.existsBy(PurchaseEntity, { id: p.id })).toBe(false);
      throw abort;
    })).rejects.toBe(abort);
    expect(await ds.manager.count(PurchaseEntity)).toBe(before);
  }));

  it('keeps purchase stale-revision and arrived-goods guards in the shared scope', async () => owner(async () => {
    await expect(ds.transaction(async m => {
      const service = PurchaseService.inTransaction(m), p = await service.create(purchaseInput());
      await expect(service.update(p.id, { ...purchaseInput(), expectedRevision: p.revision + 1 })).rejects.toThrow();
      await service.activate(p.id);
      const fresh = await m.findOneByOrFail(PurchaseEntity, { id: p.id });
      await service.arriveLine(p.id, p.lines[0].id, { expectedRevision: fresh.revision, boxCount: 2 });
      await expect(service.remove(p.id)).rejects.toThrow();
      await expect(service.update(p.id, { ...purchaseInput(), expectedRevision: fresh.revision + 1 })).rejects.toThrow();
      throw abort;
    })).rejects.toBe(abort);
  }));

  it('edits and cancels an uncommitted order and rolls back archive, inventory and payments together', async () => owner(async () => {
    const counts = await Promise.all([ds.manager.count(SaleEntity), ds.manager.count(PaymentEntity)]);
    await expect(ds.transaction(async m => {
      const service = SaleService.inTransaction(m);
      const input = { seasonId: season.id, customerId: customer.id, mode: SaleMode.PreOrder, status: OrderStatus.Active, lines: [{ boxId: box.id, overridePrice: 10 }] };
      await service.create(input);
      const row = await m.findOneByOrFail(SaleEntity, { boxId: box.id });
      await service.update(row.id, { ...input, expectedRevision: row.revision, lines: [{ boxId: box.id, overridePrice: 12 }] });
      await PaymentService.inTransaction(m).create(paymentInput());
      await service.cancelGroup(row.id);
      expect(await m.count(SaleEntity)).toBe(counts[0]);
      expect((await service.list(season.id)).some(r => r.status === OrderStatus.Cancelled)).toBe(true);
      throw abort;
    })).rejects.toBe(abort);
    expect(await Promise.all([ds.manager.count(SaleEntity), ds.manager.count(PaymentEntity)])).toEqual(counts);
    expect(await ds.query('SELECT count(*)::int AS n FROM cancelled_order')).toEqual([{ n: 0 }]);
  }));

  it('retains the delivered-order cancellation guard', async () => owner(async () => {
    await expect(ds.transaction(async m => {
      const service = SaleService.inTransaction(m);
      await service.create({ seasonId: season.id, customerId: customer.id, mode: SaleMode.PreOrder, status: OrderStatus.Active, lines: [{ boxId: box.id, overridePrice: 10 }] });
      const row = await m.findOneByOrFail(SaleEntity, { boxId: box.id });
      await service.markGroupPickedUp(row.id);
      await expect(service.cancelGroup(row.id)).rejects.toThrow();
      throw abort;
    })).rejects.toBe(abort);
  }));

  it('rolls check redemption back and retains duplicate-redemption guard', async () => owner(async () => {
    const check = await ds.transaction(m => PaymentService.inTransaction(m).create({ ...paymentInput(), method: PaymentMethod.Check, dueDate: 1700086400000 }));
    await expect(ds.transaction(async m => {
      const service = PaymentService.inTransaction(m);
      await service.redeem(check.id);
      await expect(service.redeem(check.id)).rejects.toThrow();
      throw abort;
    })).rejects.toBe(abort);
    expect((await ds.manager.findOneByOrFail(PaymentEntity, { id: check.id })).redeemedAt).toBeNull();
    await ds.manager.delete(PaymentEntity, { id: check.id });
  }));

  it('serializes competing check redemptions instead of accepting both', async () => owner(async () => {
    const check = await ds.transaction(m => PaymentService.inTransaction(m).create({ ...paymentInput(), method: PaymentMethod.Check, dueDate: 1700086400000 }));
    const outcomes = await Promise.allSettled([0, 1].map(() => ds.transaction(m => PaymentService.inTransaction(m).redeem(check.id))));
    expect(outcomes.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    await ds.manager.delete(PaymentEntity, { id: check.id });
  }));

  it('rolls closing changes and next-season creation back when a later action fails', async () => owner(async () => {
    await ds.manager.update(ProductEntity, { categoryId: season.categoryId }, { carryOver: false });
    await ds.manager.update(ProductEntity, { id: product.id }, { carryOver: true });
    const seasonCount = await ds.manager.count(SeasonEntity);
    const before = await ds.manager.find(BoxEntity, { order: { id: 'ASC' } });
    await expect(ds.transaction(async m => {
      const service = ClosingService.inTransaction(m), proposal = await service.proposal(season.id);
      expect(proposal.items.some(i => i.action === 'keep')).toBe(true);
      const result = await service.approve({ seasonId: season.id, boxIds: proposal.items.map(i => i.boxId) });
      expect(result.kept).toBeGreaterThan(0);
      expect(result.spoiled).toBeGreaterThan(0);
      expect(result.discarded).toBeGreaterThan(0);
      throw abort;
    })).rejects.toBe(abort);
    expect(await ds.manager.count(SeasonEntity)).toBe(seasonCount);
    expect(await ds.manager.find(BoxEntity, { order: { id: 'ASC' } })).toEqual(before);
  }));

  it('adapter enforces Joi validation and owner binding before any write', async () => owner(async () => {
    const adapter = new BusinessActionAdapter();
    await expect(ds.transaction(m => adapter.apply(m, { kind: 'payment.customer', input: { ...paymentInput(), amount: -1 } }, { ownerId: 1, now: Date.now() }))).rejects.toThrow();
    await expect(ds.transaction(m => adapter.apply(m, { kind: 'payment.customer', input: paymentInput() }, { ownerId: 2, now: Date.now() }))).rejects.toThrow();
    await expect(ds.transaction(m => adapter.apply(m, { kind: 'payment.customer', input: { ...paymentInput(), method: PaymentMethod.Check, dueDate: 1800000000000 } }, { ownerId: 1, now: Date.now() }))).rejects.toMatchObject({ status: 400, message: expect.stringContaining('90') });
    await expect(ds.transaction(m => adapter.apply(m, { kind: 'order.create', input: { seasonId: season.id, customerId: customer.id, mode: SaleMode.OnSpot, lines: [{ boxId: box.id }] } }, { ownerId: 1, now: Date.now() }))).rejects.toThrow();
  }));

  it('adapter preview rolls back the same multi-action path used by confirmation', async () => owner(async () => {
    const adapter = new BusinessActionAdapter();
    const counts = await Promise.all([ds.manager.count(PurchaseEntity), ds.manager.count(PaymentEntity)]);
    await expect(ds.transaction(async m => {
      const purchase = await adapter.apply(m, { kind: 'purchase.create', input: purchaseInput() }, { ownerId: 1, now: Date.now() });
      expect(purchase.createdId).toEqual(expect.any(Number));
      expect(purchase.data).toMatchObject({ supplier: supplier.name, inventoryAndDebtUnchanged: true });
      const pay = await adapter.apply(m, { kind: 'payment.customer', input: paymentInput() }, { ownerId: 1, now: Date.now() });
      expect(pay.data).toMatchObject({ amount: 25, appRecordOnly: true });
      throw abort;
    })).rejects.toBe(abort);
    expect(await Promise.all([ds.manager.count(PurchaseEntity), ds.manager.count(PaymentEntity)])).toEqual(counts);
  }));

  it('adapter uses safe domain order create/edit/activate/pickup paths', async () => owner(async () => {
    const adapter = new BusinessActionAdapter(), ctx = { ownerId: 1, now: Date.now() };
    await expect(ds.transaction(async m => {
      const input = { seasonId: season.id, customerId: customer.id, mode: SaleMode.PreOrder, status: OrderStatus.Draft, lines: [{ boxId: box.id, overrideBoxPrice: 90 }] };
      const created = await adapter.apply(m, { kind: 'order.create', input }, ctx);
      expect(created.data).toMatchObject({ total: 90, lines: [{ product: product.name, boxPrice: 90 }] });
      const id = created.createdId!;
      await adapter.apply(m, { kind: 'order.activate', targetId: id }, ctx);
      await adapter.apply(m, { kind: 'order.pickup', targetId: id }, ctx);
      await expect(adapter.apply(m, { kind: 'order.cancel', targetId: id }, ctx)).rejects.toThrow();
      throw abort;
    })).rejects.toBe(abort);
  }));

  it('adapter checks selected closing scope and returns exact loss, carry-over and discard review', async () => owner(async () => {
    const adapter = new BusinessActionAdapter(), ctx = { ownerId: 1, now: Date.now() };
    const before = await ds.manager.find(BoxEntity, { order: { id: 'ASC' } });
    await expect(ds.transaction(async m => {
      const closing = await ClosingService.inTransaction(m).proposal(season.id);
      const review = await adapter.apply(m, { kind: 'season.close', input: { seasonId: season.id, boxIds: closing.items.map(i => i.boxId) } }, ctx);
      expect(review.data).toMatchObject({ season: season.name, kept: 1 });
      expect(review.data!['items']).toHaveLength(closing.items.length);
      expect(review.data!['spoilageLoss']).toBeGreaterThan(0);
      throw abort;
    })).rejects.toBe(abort);
    expect(await ds.manager.find(BoxEntity, { order: { id: 'ASC' } })).toEqual(before);
  }));

  it('adapter records supplier check and redemption together without a bank-side effect', async () => owner(async () => {
    const adapter = new BusinessActionAdapter(), ctx = { ownerId: 1, now: Date.now() };
    const before = await ds.manager.count(PaymentEntity);
    await expect(ds.transaction(async m => {
      const review = await adapter.apply(m, { kind: 'payment.supplier', input: { seasonId: season.id, supplierId: supplier.id, method: PaymentMethod.Check, amount: 50, paidAt: 1700000000000, dueDate: 1700086400000 } }, ctx);
      expect(review.data).toMatchObject({ amount: 50, direction: 'to_supplier', appRecordOnly: true });
      const redeemed = await adapter.apply(m, { kind: 'check.redeem', targetId: review.createdId }, ctx);
      expect(redeemed.data).toMatchObject({ amount: 50, party: supplier.name });
      throw abort;
    })).rejects.toBe(abort);
    expect(await ds.manager.count(PaymentEntity)).toBe(before);
  }));

  it('resolves explicit candidate labels against real owned DB records then previews exact domain action atomically', async () => owner(async () => {
    const before = await ds.manager.count(PaymentEntity);
    const text = `רשום תשלום מלקוח ${customer.name} במזומן 50 שקלים בתאריך 2026-11-21`;
    const candidate = { kind: 'payment.customer' as const, fields: [
      { path: 'customer', value: customer.name, evidence: customer.name },
      { path: 'method', value: 'cash', evidence: 'מזומן' },
      { path: 'amount', value: 50, evidence: '50 שקלים' },
      { path: 'paidAt', value: '2026-11-21', evidence: '2026-11-21' },
    ] };
    await expect(ds.transaction(async m => {
      const actions = await new BusinessActionCandidateResolver(m).resolve(candidate, text, { ownerId: 1, conversationId: 1, currentSeasonId: season.id, previousActions: [] });
      expect(actions).toHaveLength(1);
      const review = await new BusinessActionAdapter().apply(m, actions![0], { ownerId: 1, now: Date.now() });
      expect(review.data).toMatchObject({ party: customer.name, amount: 50, appRecordOnly: true });
      throw abort;
    })).rejects.toBe(abort);
    expect(await ds.manager.count(PaymentEntity)).toBe(before);
    await runAsUser(2, async () => {
      expect(await new BusinessActionCandidateResolver(ds).resolve(candidate, text, { ownerId: 2, conversationId: 1, currentSeasonId: season.id, previousActions: [] })).toBeNull();
    });
  }));

  it('never uses another tenants payment, purchase or order IDs', async () => runAsUser(2, async () => {
    await expect(ds.transaction(m => PaymentService.inTransaction(m).create(paymentInput()))).rejects.toThrow();
    await expect(ds.transaction(m => PurchaseService.inTransaction(m).create(purchaseInput()))).rejects.toThrow();
    await expect(ds.transaction(m => SaleService.inTransaction(m).cancelGroup(box.id))).rejects.toThrow();
  }));
});
