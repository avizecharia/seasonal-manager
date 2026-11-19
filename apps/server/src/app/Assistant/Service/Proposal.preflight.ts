import { createHash } from "crypto";
import { DataSource, EntityManager, In, IsNull, Not } from "typeorm";
import {
  ChatOrderProposal,
  OrderStatus,
  SaleMode,
} from "@seasonal-manager/shared-types";
import {
  BoxEntity,
  CustomerEntity,
  ProductEntity,
  SaleEntity,
  SeasonEntity,
  SupplierEntity,
} from "../../entities/entities";
import { AssistantConversationEntity } from "../Assistant.entities";
import {
  ProposalCatalog,
  proposalPreview,
} from "../Helpers/Assistant.order-proposal";
import { currentUserId } from "../../Shared/Tenant/Tenant.helpers";

/** Internal app preflight. Caller supplies a verified managed fixture-set only. */
export interface ManagedPackBinding {
  packId: number;
  productId: number;
  supplierId: number;
  unitsPerCarton: number;
  boxIds: readonly number[];
}
export interface ExplicitOrderChoice {
  mode: SaleMode.PreOrder;
  status: OrderStatus.Active | OrderStatus.Draft;
}
export interface PreflightManifest {
  version: 1;
  ownerId: number;
  conversationId: number;
  draftId: string;
  revision: number;
  season: { id: number; name: string };
  customer: { id: number; name: string };
  choice: ExplicitOrderChoice;
  lines: {
    productId: number;
    product: string;
    supplierId: number;
    supplier: string;
    grade: string;
    boxIds: number[];
    cartons: number;
    unitsPerCarton: number;
    units: number;
    unitPrice: number;
    total: number;
  }[];
  total: number;
  fingerprint: string;
  effect: "reserve_stock" | "save_business_draft_without_reservation";
}
const fingerprint = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
function fail(reason: string): never {
  throw new Error(reason);
}
const cents = (n: number) => {
  if (
    !Number.isFinite(n) ||
    n < 0 ||
    n > 1000000 ||
    Math.abs(n * 100 - Math.round(n * 100)) > 0.000001
  )
    fail("invalid_price");
  return Math.round(n * 100);
};
export class ProposalPreflight {
  constructor(
    private readonly ds: DataSource,
    private readonly bindings: readonly ManagedPackBinding[],
    private readonly catalogVersion = 3,
  ) {}
  async inspect(
    conversationId: number,
    expectedRevision: number,
    choice: ExplicitOrderChoice,
  ): Promise<PreflightManifest> {
    if (
      !choice ||
      Object.keys(choice).sort().join(",") !== "mode,status" ||
      choice.mode !== SaleMode.PreOrder ||
      ![OrderStatus.Active, OrderStatus.Draft].includes(choice.status)
    )
      fail("explicit_order_choice_required");
    return this.ds.transaction("REPEATABLE READ", async (m) => {
      await m.query("SET TRANSACTION READ ONLY");
      return this.inspectInTransaction(
        m,
        conversationId,
        expectedRevision,
        choice,
      );
    });
  }
  /** Test-only shared transaction entry. Caller owns locks and atomic receipt. */
  async inspectInTransaction(
    m: EntityManager,
    conversationId: number,
    expectedRevision: number,
    choice: ExplicitOrderChoice,
  ): Promise<PreflightManifest> {
    const ownerId = currentUserId();
    const conversation = await m.findOneBy(AssistantConversationEntity, {
      id: conversationId,
      userId: ownerId,
      kind: "order_proposal",
    });
    if (!conversation) fail("proposal_not_found");
    const [row] = await m.query(
      'SELECT * FROM assistant_order_proposal WHERE "conversationId"=$1 AND "userId"=$2',
      [conversationId, ownerId],
    );
    if (
      !row ||
      row.catalogVersion !== this.catalogVersion ||
      row.revision !== expectedRevision ||
      row.state?.revision !== row.revision
    )
      fail("stale_or_invalid_proposal");
    const state = row.state as ChatOrderProposal;
    // Reuse the production helper's strict shape/scope check before iterating
    // metadata. Missing catalog entries at this point are expected.
    proposalPreview(
      state,
      { ownerId, conversationId, draftId: row.draftId },
      {
        seasons: [],
        customers: [],
        packs: [],
      },
    );
    if (!state.seasonId || !state.customerId) fail("incomplete_proposal");
    const season = await m.findOneBy(SeasonEntity, {
      id: state.seasonId,
      userId: ownerId,
    });
    const customer = await m.findOneBy(CustomerEntity, {
      id: state.customerId,
      userId: ownerId,
      archivedAt: IsNull(),
    });
    if (!season || !season.active || !customer)
      fail("season_or_customer_unavailable");
    const catalog: ProposalCatalog = {
      seasons: [{ id: season.id, ownerId, name: season.name }],
      customers: [{ id: customer.id, ownerId, name: customer.name }],
      packs: [],
    };
    const lines: PreflightManifest["lines"] = [];
    const selected = new Set<number>();
    for (const line of state.lines) {
      const found = this.bindings.filter((p) => p.packId === line.packId);
      if (found.length !== 1) fail("ambiguous_pack_binding");
      const binding = found[0];
      if (
        !Number.isSafeInteger(binding.unitsPerCarton) ||
        binding.unitsPerCarton < 1
      )
        fail("invalid_pack");
      const product = await m.findOneBy(ProductEntity, {
        id: binding.productId,
        userId: ownerId,
        supplierId: binding.supplierId,
        categoryId: season.categoryId,
        archivedAt: IsNull(),
      });
      const supplier = await m.findOneBy(SupplierEntity, {
        id: binding.supplierId,
        userId: ownerId,
        archivedAt: IsNull(),
      });
      if (!product || !supplier) fail("product_or_supplier_unavailable");
      const unitCents = cents(product.basePrice);
      const boxes = await m.find(BoxEntity, {
        where: {
          userId: ownerId,
          seasonId: season.id,
          productId: product.id,
          itemCount: binding.unitsPerCarton,
          closedAs: IsNull(),
          id: In(binding.boxIds),
        },
        relations: { goodsReceipt: true },
        order: { id: "ASC" },
      });
      const claimed = boxes.length
        ? await m.find(SaleEntity, {
            where: {
              userId: ownerId,
              boxId: In(boxes.map((b) => b.id)),
              status: Not(OrderStatus.Draft),
            },
            select: { boxId: true },
          })
        : [];
      const taken = new Set(claimed.map((s) => s.boxId));
      const available = boxes.filter(
        (b) =>
          !taken.has(b.id) &&
          b.goodsReceipt.userId === ownerId &&
          b.goodsReceipt.seasonId === season.id &&
          b.goodsReceipt.supplierId === supplier.id &&
          !selected.has(b.id),
      );
      catalog.packs.push({
        id: binding.packId,
        ownerId,
        seasonId: season.id,
        productId: product.id,
        product: product.name,
        supplier: supplier.name,
        grade: product.grade ?? "",
        unitsPerCarton: binding.unitsPerCarton,
        unitPrice: unitCents / 100,
        availableCartons: available.length,
      });
      if (
        !Number.isSafeInteger(line.cartons) ||
        line.cartons < 1 ||
        line.cartons > 10000 ||
        available.length < line.cartons
      )
        fail("stock_or_quantity_unavailable");
      const boxIds = available.slice(0, line.cartons).map((b) => b.id);
      boxIds.forEach((id) => selected.add(id));
      const units = line.cartons * binding.unitsPerCarton,
        totalCents = units * unitCents;
      if (!Number.isSafeInteger(units) || !Number.isSafeInteger(totalCents))
        fail("amount_overflow");
      lines.push({
        productId: product.id,
        product: product.name,
        supplierId: supplier.id,
        supplier: supplier.name,
        grade: product.grade ?? "",
        boxIds,
        cartons: line.cartons,
        unitsPerCarton: binding.unitsPerCarton,
        units,
        unitPrice: unitCents / 100,
        total: totalCents / 100,
      });
    }
    const preview = proposalPreview(
      state,
      { ownerId, conversationId, draftId: row.draftId },
      catalog,
    );
    if (preview.issues.length || preview.total === null)
      fail("incomplete_or_invalid_proposal");
    const totalCents = lines.reduce(
      (sum, line) => sum + Math.round(line.total * 100),
      0,
    );
    if (!Number.isSafeInteger(totalCents)) fail("amount_overflow");
    const manifest: Omit<PreflightManifest, "fingerprint"> = {
      version: 1,
      ownerId,
      conversationId,
      draftId: row.draftId,
      revision: expectedRevision,
      season: { id: season.id, name: season.name },
      customer: { id: customer.id, name: customer.name },
      choice: { ...choice },
      lines,
      total: totalCents / 100,
      effect:
        choice.status === OrderStatus.Active
          ? "reserve_stock"
          : "save_business_draft_without_reservation",
    };
    return { ...manifest, fingerprint: fingerprint(manifest) };
  }
          }
