/**
 * Catalog action adapter (part B): customer/supplier/product create, update,
 * remove-or-archive and restore for the assistant's reviewed action groups.
 *
 * Implements the core-owned AssistantActionAdapter contract
 * (./AssistantAction.contract, owned by the core/integration lane):
 * - Every read and write goes through the EntityManager core passes in. The
 *   adapter opens no transaction of its own, so the group's all-or-nothing
 *   rollback covers every catalog write, and a rollback-only preview
 *   transaction persists nothing.
 * - Preview-safety review (rollback leaks): all writes are SQL inside the
 *   passed manager; advisory locks are pg_advisory_xact_lock (released on
 *   rollback); SET LOCAL is transaction-scoped; pessimistic_write row locks
 *   release on rollback. No network, notifications, caches, files or session
 *   state. Primary-key sequences may advance on a rolled-back preview (id
 *   gaps only, no data effect). archivedAt stamps use ctx.now, not a local
 *   clock read.
 *
 * Domain parity (no parallel rules): input validation reuses the shared Joi
 * validators; ownership filtering is userId = ctx.ownerId on every query;
 * duplicate-name, archived-edit and delete-or-archive rules mirror
 * Partners/Customer, Partners/Supplier and Product services/DALs with the
 * same Hebrew messages. Customer creation reuses
 * CustomerDal.createInTransaction (same advisory lock + duplicate check).
 * Supplier create/update and product create get the same xact-scoped
 * duplicate guard so the rule also holds under concurrent confirmations;
 * the lock key is distinct per entity type to avoid needless serialization.
 */
import { BadRequestException } from '@nestjs/common';
import { EntityManager, IsNull, Not } from 'typeorm';
import {
  CreateCustomerInput,
  CreateProductInput,
  CreateSupplierInput,
  UpdateCustomerInput,
  UpdateProductInput,
  UpdateSupplierInput,
  ValidationResult,
  validateCustomerInput,
  validateCustomerUpdate,
  validateProductInput,
  validateProductUpdate,
  validateSupplierInput,
  validateSupplierUpdate,
} from '@seasonal-manager/shared-types';
import {
  BoxEntity,
  CustomerEntity,
  GoodsReceiptEntity,
  PaymentEntity,
  ProductEntity,
  PurchaseEntity,
  PurchaseLineEntity,
  SaleEntity,
  SeasonEntity,
  SupplierEntity,
} from '../../entities/entities';
import { CustomerDal } from '../../Partners/Customer/Dal/Customer.dal';
import { runAsUser } from '../../Shared/Tenant/Tenant.helpers';
import type {
  AssistantAction,
  AssistantActionAdapter,
  AssistantActionContext,
  AssistantActionKind,
  AssistantActionResult,
} from './AssistantAction.contract';

const CATALOG_KINDS: ReadonlySet<string> = new Set([
  'customer.create',
  'customer.update',
  'customer.remove',
  'customer.restore',
  'supplier.create',
  'supplier.update',
  'supplier.remove',
  'supplier.restore',
  'product.create',
  'product.update',
  'product.remove',
  'product.restore',
]);

/** Advisory xact-lock key classes per entity type (customer's -2147483647 is
 * the existing domain key from CustomerDal; supplier/product get their own). */
const SUPPLIER_NAME_LOCK = -2147483646;
const PRODUCT_IDENTITY_LOCK = -2147483645;

const fail = (message: string): never => {
  throw new BadRequestException(message);
};

function validated<T>(result: ValidationResult<T>): T {
  // Property-presence narrowing: this repo compiles with strict:false, where
  // boolean-discriminant narrowing of a generic union is not applied.
  if ('errors' in result) fail(result.errors.join('. '));
  return (result as { ok: true; value: T }).value;
}

function requireTargetId(action: AssistantAction): number {
  const id = action.targetId;
  if (!Number.isSafeInteger(id) || (id as number) <= 0) fail('נדרש מזהה יעד תקין');
  return id as number;
}

export class CatalogActionAdapter implements AssistantActionAdapter {
  supports(kind: string): boolean {
    return CATALOG_KINDS.has(kind);
  }

  async apply(
    m: EntityManager,
    action: AssistantAction,
    ctx: AssistantActionContext,
  ): Promise<AssistantActionResult> {
    switch (action.kind) {
      case 'customer.create':
        return this.createCustomer(m, action, ctx);
      case 'customer.update':
        return this.updateCustomer(m, action, ctx);
      case 'customer.remove':
        return this.removeCustomer(m, action, ctx);
      case 'customer.restore':
        return this.restoreCustomer(m, action, ctx);
      case 'supplier.create':
        return this.createSupplier(m, action, ctx);
      case 'supplier.update':
        return this.updateSupplier(m, action, ctx);
      case 'supplier.remove':
        return this.removeSupplier(m, action, ctx);
      case 'supplier.restore':
        return this.restoreSupplier(m, action, ctx);
      case 'product.create':
        return this.createProduct(m, action, ctx);
      case 'product.update':
        return this.updateProduct(m, action, ctx);
      case 'product.remove':
        return this.removeProduct(m, action, ctx);
      case 'product.restore':
        return this.restoreProduct(m, action, ctx);
      default:
        return fail(`פעולה לא נתמכת: ${action.kind}`);
    }
  }

  // ---------- customer ----------

  private async createCustomer(
    m: EntityManager,
    action: AssistantAction,
    ctx: AssistantActionContext,
  ): Promise<AssistantActionResult> {
    const input = validated(validateCustomerInput(action.input ?? {})) as CreateCustomerInput;
    // Reuses the domain's transactional create (advisory lock + active-name
    // duplicate check + insert). It reads the tenant from the ALS context, so
    // pin it to the ctx owner the core confirmed.
    const saved = await runAsUser(ctx.ownerId, () =>
      CustomerDal.createInTransaction(m, input),
    );
    return {
      kind: action.kind,
      title: `יצירת לקוח: ${saved.name}`,
      data: { name: saved.name, phone: saved.phone, email: saved.email, ...('type' in saved?{type:saved.type}:{}) },
      createdId: saved.id,
      refresh: ['customers'],
    };
  }

  private async updateCustomer(
    m: EntityManager,
    action: AssistantAction,
    ctx: AssistantActionContext,
  ): Promise<AssistantActionResult> {
    const id = requireTargetId(action);
    const patch = validated(validateCustomerUpdate(action.input ?? {})) as UpdateCustomerInput;
    const customer = await m.findOne(CustomerEntity, {
      where: { id, userId: ctx.ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!customer) fail('הלקוח לא נמצא');
    if (customer.archivedAt) fail('הלקוח בארכיון - שחזרו אותו מהארכיון כדי לערוך');
    const record: Partial<CustomerEntity> = {};
    for (const key of ['name', 'phone', 'email', 'type'] as const)
      if (patch[key] !== undefined) (record as Record<string, unknown>)[key] = patch[key];
    if (patch.name !== undefined && patch.name !== customer.name) {
      // Domain rule from CustomerDal.update: one active name per owner,
      // re-checked under the owner's advisory lock.
      await m.query("SET LOCAL lock_timeout='5s'");
      await m.query('SELECT pg_advisory_xact_lock($1,-2147483647)', [ctx.ownerId]);
      const duplicate = await m.findOneBy(CustomerEntity, {
        userId: ctx.ownerId,
        name: patch.name,
        archivedAt: IsNull(),
      });
      if (duplicate && duplicate.id !== id) fail('לקוח בשם זה כבר קיים');
    }
    await m.update(CustomerEntity, { id, userId: ctx.ownerId }, record);
    return {
      kind: action.kind,
      title: `עריכת לקוח: ${record.name ?? customer.name}`,
      data: { id, before: Object.fromEntries(Object.keys(record).map(k=>[k,(customer as any)[k]])), after: record },
      refresh: ['customers'],
    };
  }

  private async removeCustomer(
    m: EntityManager,
    action: AssistantAction,
    ctx: AssistantActionContext,
  ): Promise<AssistantActionResult> {
    const id = requireTargetId(action);
    // Domain rule from CustomerDal.deleteOrArchive: re-evaluate links under a
    // row lock; history keeps the record archived, no links means real delete.
    const customer = await m.findOne(CustomerEntity, {
      where: { id, userId: ctx.ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!customer) fail('הלקוח לא נמצא');
    const [sales, payments] = await Promise.all([
      m.count(SaleEntity, { where: { customerId: id, userId: ctx.ownerId } }),
      m.count(PaymentEntity, { where: { customerId: id, userId: ctx.ownerId } }),
    ]);
    if (sales > 0 || payments > 0) {
      await m.update(CustomerEntity, { id, userId: ctx.ownerId }, { archivedAt: ctx.now });
      return {
        kind: action.kind,
        title: `הלקוח ${customer.name} יועבר לארכיון`,
        data: { id, archived: true, linkedSales: sales, linkedPayments: payments },
        refresh: ['customers'],
      };
    }
    await m.delete(CustomerEntity, { id, userId: ctx.ownerId });
    return {
      kind: action.kind,
      title: `הלקוח ${customer.name} יימחק לצמיתות, לא ניתן לשחזר`,
      data: { id, archived: false },
      refresh: ['customers'],
    };
  }

  private async restoreCustomer(
    m: EntityManager,
    action: AssistantAction,
    ctx: AssistantActionContext,
  ): Promise<AssistantActionResult> {
    const id = requireTargetId(action);
    // Domain parity with CustomerDal.restore: no duplicate-name re-check.
    const customer = await m.findOneBy(CustomerEntity, { id, userId: ctx.ownerId });
    if (!customer) fail('הלקוח לא נמצא');
    await m.update(CustomerEntity, { id, userId: ctx.ownerId }, { archivedAt: null });
    return {
      kind: action.kind,
      title: `הלקוח ${customer.name} ישוחזר מהארכיון`,
      data: { id },
      refresh: ['customers'],
    };
  }

  // ---------- supplier ----------

  private async createSupplier(
    m: EntityManager,
    action: AssistantAction,
    ctx: AssistantActionContext,
  ): Promise<AssistantActionResult> {
    const input = validated(validateSupplierInput(action.input ?? {})) as CreateSupplierInput;
    // Domain rule: one active name per owner ('ספק בשם זה כבר קיים'). The
    // advisory lock gives the rule the same concurrency protection the
    // customer create has, inside the group's transaction.
    await m.query("SET LOCAL lock_timeout='5s'");
    await m.query('SELECT pg_advisory_xact_lock($1,$2)', [ctx.ownerId, SUPPLIER_NAME_LOCK]);
    if (
      await m.exists(SupplierEntity, {
        where: { userId: ctx.ownerId, name: input.name, archivedAt: IsNull() },
      })
    )
      fail('ספק בשם זה כבר קיים');
    const saved = await m.save(
      SupplierEntity,
      m.create(SupplierEntity, {
        userId: ctx.ownerId,
        name: input.name,
        phone: input.phone ?? null,
        email: input.email ?? null,
      }),
    );
    return {
      kind: action.kind,
      title: `יצירת ספק: ${saved.name}`,
      data: { name: saved.name, phone: saved.phone, email: saved.email, ...('type' in saved?{type:saved.type}:{}) },
      createdId: saved.id,
      refresh: ['suppliers'],
    };
  }

  private async updateSupplier(
    m: EntityManager,
    action: AssistantAction,
    ctx: AssistantActionContext,
  ): Promise<AssistantActionResult> {
    const id = requireTargetId(action);
    const patch = validated(validateSupplierUpdate(action.input ?? {})) as UpdateSupplierInput;
    const supplier = await m.findOne(SupplierEntity, {
      where: { id, userId: ctx.ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!supplier) fail('הספק לא נמצא');
    if (supplier.archivedAt) fail('הספק בארכיון - שחזרו אותו מהארכיון כדי לערוך');
    const record: Partial<SupplierEntity> = {};
    for (const key of ['name', 'phone', 'email'] as const)
      if (patch[key] !== undefined) (record as Record<string, unknown>)[key] = patch[key];
    if (patch.name !== undefined && patch.name !== supplier.name) {
      await m.query("SET LOCAL lock_timeout='5s'");
      await m.query('SELECT pg_advisory_xact_lock($1,$2)', [ctx.ownerId, SUPPLIER_NAME_LOCK]);
      const duplicate = await m.findOneBy(SupplierEntity, {
        userId: ctx.ownerId,
        name: patch.name,
        archivedAt: IsNull(),
      });
      if (duplicate && duplicate.id !== id) fail('ספק בשם זה כבר קיים');
    }
    await m.update(SupplierEntity, { id, userId: ctx.ownerId }, record);
    return {
      kind: action.kind,
      title: `עריכת ספק: ${record.name ?? supplier.name}`,
      data: { id, before: Object.fromEntries(Object.keys(record).map(k=>[k,(supplier as any)[k]])), after: record },
      refresh: ['suppliers'],
    };
  }

  private async removeSupplier(
    m: EntityManager,
    action: AssistantAction,
    ctx: AssistantActionContext,
  ): Promise<AssistantActionResult> {
    const id = requireTargetId(action);
    // Domain rule from SupplierDal.deleteOrArchive: products, goods receipts,
    // purchases or payments keep the record archived instead of deleted.
    const supplier = await m.findOne(SupplierEntity, {
      where: { id, userId: ctx.ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!supplier) fail('הספק לא נמצא');
    const [products, receipts, purchases, payments] = await Promise.all([
      m.count(ProductEntity, { where: { supplierId: id, userId: ctx.ownerId } }),
      m.count(GoodsReceiptEntity, { where: { supplierId: id, userId: ctx.ownerId } }),
      m.count(PurchaseEntity, { where: { supplierId: id, userId: ctx.ownerId } }),
      m.count(PaymentEntity, { where: { supplierId: id, userId: ctx.ownerId } }),
    ]);
    if (products + receipts + purchases + payments > 0) {
      await m.update(SupplierEntity, { id, userId: ctx.ownerId }, { archivedAt: ctx.now });
      return {
        kind: action.kind,
        title: `הספק ${supplier.name} יועבר לארכיון`,
        data: { id, archived: true, linkedProducts: products, linkedPurchases: purchases },
        refresh: ['suppliers'],
      };
    }
    await m.delete(SupplierEntity, { id, userId: ctx.ownerId });
    return {
      kind: action.kind,
      title: `הספק ${supplier.name} יימחק לצמיתות, לא ניתן לשחזר`,
      data: { id, archived: false },
      refresh: ['suppliers'],
    };
  }

  private async restoreSupplier(
    m: EntityManager,
    action: AssistantAction,
    ctx: AssistantActionContext,
  ): Promise<AssistantActionResult> {
    const id = requireTargetId(action);
    const supplier = await m.findOneBy(SupplierEntity, { id, userId: ctx.ownerId });
    if (!supplier) fail('הספק לא נמצא');
    await m.update(SupplierEntity, { id, userId: ctx.ownerId }, { archivedAt: null });
    return {
      kind: action.kind,
      title: `הספק ${supplier.name} ישוחזר מהארכיון`,
      data: { id },
      refresh: ['suppliers'],
    };
  }

  // ---------- product ----------

  /** Domain identity rule (ProductDal.existsSame): category + supplier + name
   * + species + grade, null-aware, including archived rows. */
  private productIdentityWhere(
    ownerId: number,
    identity: {
      categoryId: number;
      supplierId: number;
      name: string;
      species?: string;
      grade?: string;
    },
    excludeId?: number,
  ) {
    return {
      userId: ownerId,
      categoryId: identity.categoryId,
      supplierId: identity.supplierId,
      name: identity.name,
      species: identity.species ?? IsNull(),
      grade: identity.grade ?? IsNull(),
      ...(excludeId ? { id: Not(excludeId) } : {}),
    };
  }

  private async createProduct(
    m: EntityManager,
    action: AssistantAction,
    ctx: AssistantActionContext,
  ): Promise<AssistantActionResult> {
    const input = validated(validateProductInput(action.input ?? {})) as CreateProductInput;
    // Domain rules from ProductService.create: owned season fixes the
    // category, the supplier must be owned, the identity must be unique.
    const season = await m.findOneBy(SeasonEntity, { id: input.seasonId, userId: ctx.ownerId });
    if (!season) fail('העונה לא נמצאה');
    if (!(await m.exists(SupplierEntity, { where: { id: input.supplierId, userId: ctx.ownerId } })))
      fail('הספק לא נמצא');
    await m.query("SET LOCAL lock_timeout='5s'");
    await m.query('SELECT pg_advisory_xact_lock($1,$2)', [ctx.ownerId, PRODUCT_IDENTITY_LOCK]);
    const identity = {
      categoryId: season.categoryId,
      supplierId: input.supplierId,
      name: input.name,
      species: input.species,
      grade: input.grade,
    };
    if (await m.exists(ProductEntity, { where: this.productIdentityWhere(ctx.ownerId, identity) }))
      fail('המוצר כבר קיים אצל הספק הזה');
    const saved = await m.save(
      ProductEntity,
      m.create(ProductEntity, {
        userId: ctx.ownerId,
        ...identity,
        carryOver: input.carryOver ?? true,
        basePrice: input.basePrice,
        purchaseCost: input.purchaseCost ?? null,
        alertThreshold: input.alertThreshold ?? 0,
      }),
    );
    return {
      kind: action.kind,
      title: `יצירת מוצר: ${saved.name}`,
      data: { name: saved.name, season: season.name, supplier: (await m.findOneBy(SupplierEntity,{id:input.supplierId,userId:ctx.ownerId}))!.name, species: saved.species, grade: saved.grade, basePrice: saved.basePrice, purchaseCost: saved.purchaseCost, carryOver: saved.carryOver, alertThreshold: saved.alertThreshold },
      createdId: saved.id,
      refresh: ['products'],
    };
  }

  private async updateProduct(
    m: EntityManager,
    action: AssistantAction,
    ctx: AssistantActionContext,
  ): Promise<AssistantActionResult> {
    const id = requireTargetId(action);
    const patch = validated(validateProductUpdate(action.input ?? {})) as UpdateProductInput;
    const current = await m.findOne(ProductEntity, {
      where: { id, userId: ctx.ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!current) fail('המוצר לא נמצא');
    if (current.archivedAt) fail('המוצר בארכיון - שחזרו אותו מהארכיון כדי לערוך');
    const identity = {
      categoryId: current.categoryId,
      supplierId: current.supplierId,
      name: patch.name ?? current.name,
      species: (patch.species === undefined ? current.species : patch.species) ?? undefined,
      grade: (patch.grade === undefined ? current.grade : patch.grade) ?? undefined,
    };
    if (
      await m.exists(ProductEntity, {
        where: this.productIdentityWhere(ctx.ownerId, identity, id),
      })
    )
      fail('המוצר כבר קיים אצל הספק הזה');
    // Domain rule from ProductDal.update: a new base price never rewrites
    // history - sales without their own price keep the old price pinned.
    if (patch.basePrice !== undefined && patch.basePrice !== Number(current.basePrice)) {
      await m.query(
        `UPDATE "sale" SET "overridePrice" = $1 WHERE "overridePrice" IS NULL AND "userId" = $2 AND "boxId" IN (SELECT b."id" FROM "box" b WHERE b."productId" = $3 AND b."userId" = $2)`,
        [current.basePrice, ctx.ownerId, id],
      );
    }
    await m.update(ProductEntity, { id, userId: ctx.ownerId }, patch);
    return {
      kind: action.kind,
      title: `עריכת מוצר: ${identity.name}`,
      data: { id, before: Object.fromEntries(Object.keys(patch).map(k=>[k,(current as any)[k]])), after: patch },
      refresh: ['products'],
    };
  }

  private async removeProduct(
    m: EntityManager,
    action: AssistantAction,
    ctx: AssistantActionContext,
  ): Promise<AssistantActionResult> {
    const id = requireTargetId(action);
    // Domain rule from ProductDal.deleteOrArchive: boxes or purchase lines
    // keep the record archived instead of deleted.
    const product = await m.findOne(ProductEntity, {
      where: { id, userId: ctx.ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!product) fail('המוצר לא נמצא');
    const [boxes, lines] = await Promise.all([
      m.count(BoxEntity, { where: { productId: id, userId: ctx.ownerId } }),
      m.count(PurchaseLineEntity, { where: { productId: id, userId: ctx.ownerId } }),
    ]);
    if (boxes + lines > 0) {
      await m.update(ProductEntity, { id, userId: ctx.ownerId }, { archivedAt: ctx.now });
      return {
        kind: action.kind,
        title: `המוצר ${product.name} יועבר לארכיון`,
        data: { id, archived: true, linkedBoxes: boxes, linkedPurchaseLines: lines },
        refresh: ['products'],
      };
    }
    await m.delete(ProductEntity, { id, userId: ctx.ownerId });
    return {
      kind: action.kind,
      title: `המוצר ${product.name} יימחק לצמיתות, לא ניתן לשחזר`,
      data: { id, archived: false },
      refresh: ['products'],
    };
  }

  private async restoreProduct(
    m: EntityManager,
    action: AssistantAction,
    ctx: AssistantActionContext,
  ): Promise<AssistantActionResult> {
    const id = requireTargetId(action);
    const product = await m.findOneBy(ProductEntity, { id, userId: ctx.ownerId });
    if (!product) fail('המוצר לא נמצא');
    await m.update(ProductEntity, { id, userId: ctx.ownerId }, { archivedAt: null });
    return {
      kind: action.kind,
      title: `המוצר ${product.name} ישוחזר מהארכיון`,
      data: { id },
      refresh: ['products'],
    };
  }
}
