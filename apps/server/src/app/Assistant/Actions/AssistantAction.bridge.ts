import {
  CustomerProposal, CustomerProposalCatalogRow, SupplierProposal, SupplierProposalCatalogRow,
  ProposalContext, createCustomerSchema, createSupplierSchema, createSaleSchema, createPurchaseSchema,
} from '@seasonal-manager/shared-types';
import type { AssistantAction } from './AssistantAction.contract';
import { customerProposalPreview } from '../Helpers/Assistant.customer-proposal';
import { supplierProposalPreview } from '../Helpers/Assistant.supplier-proposal';
import type { PreflightManifest } from '../Service/Proposal.preflight';
import { buildPurchaseManifest, PurchasePreflightManifest } from '../Helpers/Assistant.purchase-manifest';
import type { Schema } from 'joi';

function checked(schema: Schema, value: unknown): Record<string, unknown> {
  const result = schema.validate(value, { convert: false, allowUnknown: false, stripUnknown: false });
  if (result.error) throw new Error('invalid_action_bridge_fields');
  return result.value;
}
function bound(source: { ownerId: number; conversationId: number; draftId: string; revision: number }, ctx: ProposalContext, revision: number) {
  if (source.ownerId !== ctx.ownerId || source.conversationId !== ctx.conversationId || source.draftId !== ctx.draftId || source.revision !== revision)
    throw new Error('stale_or_unbound_action_bridge');
}
/** Server-loaded drafts only. Does not replace the owning lane's gate, fixture,
 * revision/preflight checks, or core's fresh snapshot at review and commit. */
export function customerDraftActions(state: CustomerProposal, ctx: ProposalContext, revision: number, catalog: readonly CustomerProposalCatalogRow[]): AssistantAction[] {
  if (state.revision !== revision || !customerProposalPreview(state, ctx, catalog).readyForReview) throw new Error('customer_bridge_not_ready');
  return [{ kind: 'customer.create', input: checked(createCustomerSchema, state.fields) }];
}
export function supplierDraftActions(state: SupplierProposal, ctx: ProposalContext, revision: number, catalog: readonly SupplierProposalCatalogRow[]): AssistantAction[] {
  if (state.revision !== revision || !supplierProposalPreview(state, ctx, catalog).readyForReview) throw new Error('supplier_bridge_not_ready');
  return [{ kind: 'supplier.create', input: checked(createSupplierSchema, state.fields) }];
}
/** Uses the exact owned boxes chosen by the existing server-side preflight.
 * No product-to-box allocation, model IDs or new inventory policy here. */
export function orderManifestActions(manifest: PreflightManifest, ctx: ProposalContext, revision: number): AssistantAction[] {
  bound(manifest, ctx, revision);
  if (!manifest.lines.length || manifest.lines.some(l => l.boxIds.length !== l.cartons) || new Set(manifest.lines.flatMap(l => l.boxIds)).size !== manifest.lines.flatMap(l => l.boxIds).length)
    throw new Error('invalid_order_bridge_boxes');
  return [{ kind: 'order.create', input: checked(createSaleSchema, {
    seasonId: manifest.season.id, customerId: manifest.customer.id,
    mode: manifest.choice.mode, status: manifest.choice.status,
    lines: manifest.lines.flatMap(l => l.boxIds.map(boxId => ({ boxId, overridePrice: l.unitPrice }))),
  }) }];
}
export function purchaseManifestActions(manifest: PurchasePreflightManifest, ctx: ProposalContext, revision: number): AssistantAction[] {
  bound(manifest, ctx, revision);
  // Rebuild the pure manifest to revalidate cost mode, status, product uniqueness
  // and amounts. The service still re-runs its fresh preflight before applying.
  const current = buildPurchaseManifest(manifest);
  if (current.fingerprint !== manifest.fingerprint) throw new Error('stale_purchase_bridge_manifest');
  const input = {
    seasonId: current.season.id, supplierId: current.supplier?.id ?? 1,
    type: current.type, status: current.status,
    ...(current.consignmentPercent == null ? {} : { consignmentPercent: current.consignmentPercent }),
    lines: current.lines.map(l => ({ productId: l.productId, boxCount: l.boxCount, itemsPerBox: l.itemsPerBox,
      ...(l.unitCost == null ? {} : { unitCost: l.unitCost }),
      ...(l.boxPriceCents == null ? {} : { boxPrice: l.boxPriceCents / 100 }),
    })),
  };
  const validated = checked(createPurchaseSchema, input);
  if (!current.newSupplier) return [{ kind: 'purchase.create', input: validated }];
  // The placeholder is validation-only, never an actual supplier selection.
  const supplierRef = `purchase_supplier_${ctx.conversationId}_${revision}`;
  return [
    { kind: 'supplier.create', ref: supplierRef, input: checked(createSupplierSchema, current.newSupplier) },
    { kind: 'purchase.create', input: { ...validated, supplierId: { $ref: supplierRef } } },
  ];
}
