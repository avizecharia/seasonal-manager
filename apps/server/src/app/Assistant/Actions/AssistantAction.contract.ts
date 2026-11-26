import type { EntityManager } from 'typeorm';
export type AssistantActionKind = 'sale.create' | 'customer.create' | 'customer.update' | 'customer.remove' | 'customer.restore' | 'supplier.create' | 'supplier.update' | 'supplier.remove' | 'supplier.restore' | 'product.create' | 'product.update' | 'product.remove' | 'product.restore' | 'order.create' | 'order.update' | 'order.cancel' | 'order.activate' | 'order.pickup' | 'purchase.create' | 'purchase.update' | 'purchase.remove' | 'purchase.activate' | 'payment.customer' | 'payment.supplier' | 'check.redeem' | 'season.close';
export interface AssistantAction {
    kind: AssistantActionKind;
    targetId?: number;
    input?: Record<string, unknown>;
    /** Optional name for this action's newly created record, usable by later actions. */
    ref?: string;
}
/** Core resolves {$ref:'name'} objects from earlier results before calling the adapter. */
export interface AssistantActionContext {
    ownerId: number;
    now: number;
}
export interface AssistantActionResult {
    kind: AssistantActionKind;
    title: string;
    /** Safe user-readable result/impact, never credentials or whole entities. */
    data?: Record<string, unknown>;
    /** Newly created primary record, used by core local refs. */
    createdId?: number;
    /** Events from existing app refresh vocabulary, UI integration may map these. */
    refresh: string[];
}
export interface AssistantActionAdapter {
    supports(kind: string): boolean;
    /** MUST use only this active manager. No own transaction, network, or external effects.
     * Same method is used in a rollback-only preview transaction and confirmed commit.
     * Reuse existing domain validation; input must be checked with existing Joi schemas.
     * Core owns identity, CSRF, explicit confirmation, expiry, fingerprints, receipt,
     * reference substitution, all-or-nothing group transaction and stale-owner snapshot.
     */
    apply(m: EntityManager, action: AssistantAction, ctx: AssistantActionContext): Promise<AssistantActionResult>;
}
