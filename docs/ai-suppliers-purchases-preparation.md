# Supplier and purchase assistant preparation

Base: seasonal-manager dev 92ff06b. This is local preparation, not a deployed feature.

## Existing business rules reused

- `createSupplierSchema`: name required, phone/email optional. No tax identifier or address field exists in this input contract.
- `createPurchaseSchema`: season and supplier required, one or more unique product lines, whole carton count and units per carton. Regular goods require nonnegative unit cost. Consignment requires its percentage and rejects purchase cost.
- `PurchaseService`: supplier and season must belong to the session owner. Each product must belong to that supplier and the season's category. Supplier/product archive rules still apply.
- Purchase creation does not receive goods. The existing arrival action controls inventory, debt and the later fulfilled state. Purchase draft and active states remain different.

## Added local skeleton

`Assistant.extensions-prep.ts` contains pure mock-candidate functions for supplier and purchase drafts. They use existing shared Joi validators, explicit owner/conversation/draft binding, revision checks, copied immutable candidates and owned reference catalogs. The purchase mock requires an explicit draft/active choice instead of silently choosing the ordinary form default.

These helpers are not wired to AppModule, HTTP routes, a model, a database writer, or a user-facing screen. `saveAvailable` is always false. Four tests cover schema reuse, duplicate names, regular/consignment differences, whole cartons, duplicate products, tenant/category/supplier ownership, stale revisions and prior-state preservation.

This is a candidate-validation scaffold, not a natural-language interpreter or an authorization layer. An eventual interpreter must not be allowed to supply authoritative database IDs. Server-side reference resolution, literal-value grounding, clarification and persistent draft handling are still required before connecting it to chat.

## Next implementation sequence

1. Build supplier conversation collection and correction using the existing customer draft pattern and shared partner validation. Keep save isolated behind deterministic review/confirmation.
2. Build purchase draft collection against a server-owned catalog. Show season, supplier, goods type, carton counts, units, cost or consignment percentage and explicit purchase status together.
3. Clarify ambiguous references. Never create missing suppliers/products as a side effect of collecting a purchase.
4. Only after draft acceptance, add a separate all-or-nothing review/commit path using the business service transaction rules. Do not copy order inventory reservation logic into purchases.
5. Test recovery, retries, cross-user IDs, concurrent edits, category/supplier drift and rollback before any development-site rollout.

## Decisions not made by this work

- Creating a missing supplier or product inside a purchase conversation is not implemented. Whether to support it as a separately previewed multi-action transaction remains a later product decision.
- VAT, returns, destructive operations and modifications to saved records are not added.
- There is no change to pricing rules. In particular, negative sale-price support does not authorize negative purchase costs, which the current shared purchase schema rejects.
- No new required fields, payment behavior, automatic receipt, default season or default status are invented.
