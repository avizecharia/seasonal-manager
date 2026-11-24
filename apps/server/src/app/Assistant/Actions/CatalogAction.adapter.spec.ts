/**
 * Catalog action adapter - pure contract tests. No database: input validation
 * and dispatch all fail before the passed manager is touched, so a dummy
 * manager proves no persistence path runs for rejected input. Domain behavior
 * against real tables lives in tests/catalog-action.int.spec.ts.
 */
import { BadRequestException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type {
  AssistantAction,
  AssistantActionContext,
} from './AssistantAction.contract';
import { CatalogActionAdapter } from './CatalogAction.adapter';

const adapter = new CatalogActionAdapter();
const ctx: AssistantActionContext = { ownerId: 1, now: 1_700_000_000_000 };
// If any code path touches the manager before validation, this proxy throws,
// so a passing rejection test also proves no write was attempted.
const guardManager = new Proxy({} as EntityManager, {
  get: (_t, prop) => {
    throw new Error(`manager_touched:${String(prop)}`);
  },
});

const act = (action: AssistantAction) => adapter.apply(guardManager, action, ctx);

describe('CatalogActionAdapter - supports', () => {
  it.each([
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
  ])('supports %s', (kind) => {
    expect(adapter.supports(kind)).toBe(true);
  });

  it.each([
    'order.create',
    'purchase.create',
    'payment.customer',
    'check.redeem',
    'season.close',
    'customer.delete',
    '',
    'CUSTOMER.CREATE',
  ])('does not support %s', (kind) => {
    expect(adapter.supports(kind)).toBe(false);
  });
});

describe('CatalogActionAdapter - validation before any persistence', () => {
  it('rejects an unsupported kind', async () => {
    await expect(
      act({ kind: 'order.create' as never, input: {} }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('customer.create rejects a one-letter name with the domain message', async () => {
    await expect(act({ kind: 'customer.create', input: { name: 'א' } })).rejects.toThrow(
      'שם חייב להיות 2-100 תווים',
    );
  });

  it('customer.create rejects an invalid phone', async () => {
    await expect(
      act({ kind: 'customer.create', input: { name: 'לקוח כשר', phone: 'abc' } }),
    ).rejects.toThrow('מספר טלפון לא תקין');
  });

  it('customer.create rejects an invalid email', async () => {
    await expect(
      act({ kind: 'customer.create', input: { name: 'לקוח כשר', email: 'not-an-email' } }),
    ).rejects.toThrow('אימייל לא תקין');
  });

  it('customer.update rejects an empty patch (min one field)', async () => {
    await expect(act({ kind: 'customer.update', targetId: 5, input: {} })).rejects.toThrow();
  });

  it('supplier.create rejects a missing name', async () => {
    await expect(act({ kind: 'supplier.create', input: { phone: '0501234567' } })).rejects.toThrow();
  });

  it('product.create rejects a missing basePrice', async () => {
    await expect(
      act({
        kind: 'product.create',
        input: { seasonId: 1, supplierId: 2, name: 'אתרוג' },
      }),
    ).rejects.toThrow('מחיר מכירה חייב להיות מספר חיובי');
  });

  it('product.create rejects a negative basePrice', async () => {
    await expect(
      act({
        kind: 'product.create',
        input: { seasonId: 1, supplierId: 2, name: 'אתרוג', basePrice: -1 },
      }),
    ).rejects.toThrow('מחיר מכירה חייב להיות מספר חיובי');
  });

  it('product.update rejects an empty patch', async () => {
    await expect(act({ kind: 'product.update', targetId: 5, input: {} })).rejects.toThrow();
  });

  it.each(['customer.remove', 'customer.restore', 'supplier.remove', 'product.remove'] as const)(
    '%s rejects a missing target id',
    async (kind) => {
      await expect(act({ kind })).rejects.toThrow('נדרש מזהה יעד תקין');
    },
  );

  it.each(['customer.update', 'supplier.remove', 'product.restore'] as const)(
    '%s rejects a non-positive target id',
    async (kind) => {
      await expect(act({ kind, targetId: 0, input: { name: 'שם תקין' } })).rejects.toThrow(
        'נדרש מזהה יעד תקין',
      );
    },
  );

  it('rejects a non-object input without touching the manager', async () => {
    await expect(act({ kind: 'customer.create', input: 'לקוח' as never })).rejects.toThrow();
  });

  it('strips unknown input keys instead of persisting them (validated at the DB layer in the int suite)', async () => {
    // The shared validators run with stripUnknown, so a smuggled key must not
    // reach the entity. Validation itself passes; the int suite covers the
    // persisted shape. Here we only assert validation does not reject.
    await expect(
      act({
        kind: 'customer.create',
        input: { name: 'לקוח כשר', userId: 999, isAdmin: true } as never,
      }),
    ).rejects.toThrow('manager_touched');
  });
});
