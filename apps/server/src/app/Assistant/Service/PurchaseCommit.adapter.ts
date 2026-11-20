/**
 * TypeORM adapter for the purchase lane's atomic commit. Wires the pure
 * commitPurchaseManifest executor to real tables inside one database
 * transaction: optional supplier, purchase, purchase lines, and the durable
 * lane receipt. Reuses the existing entities and the tenant context exactly as
 * the existing DALs do; owns no money formula and no validation (the reviewed
 * manifest is the input).
 *
 * per_box_exact lines persist through the canonical contract's
 * purchase_line.boxPrice column (money owner's price migration).
 */
import { DataSource, EntityManager } from "typeorm";
import { GoodsType, PurchaseStatus } from "@seasonal-manager/shared-types";
import {
  PurchaseEntity,
  PurchaseLineEntity,
  SupplierEntity,
} from "../../entities/entities";
import { currentUserId } from "../../Shared/Tenant/Tenant.helpers";
import { nowMs } from "../../Shared/Helpers/BusinessDate.helpers";
import type {
  PurchaseCommitReceipt,
  PurchaseCommitStore,
  PurchaseCommitTx,
} from "../Helpers/Assistant.purchase-commit";
import type { PurchaseManifestLine } from "../Helpers/Assistant.purchase-manifest";

function fail(reason: string): never {
  throw new Error(reason);
}

class TypeOrmPurchaseCommitTx implements PurchaseCommitTx {
  constructor(private readonly m: EntityManager) {}
  private owner(): number {
    return currentUserId();
  }
  async insertSupplier(ref: {
    name: string;
    phone?: string;
    email?: string;
  }): Promise<number> {
    const saved = await this.m.save(
      SupplierEntity,
      this.m.create(SupplierEntity, {
        userId: this.owner(),
        name: ref.name,
        phone: ref.phone ?? null,
        email: ref.email ?? null,
      }),
    );
    return saved.id;
  }
  async insertPurchase(input: {
    seasonId: number;
    supplierId: number;
    type: GoodsType;
    consignmentPercent: number | null;
    status: PurchaseStatus.Draft | PurchaseStatus.Active;
  }): Promise<number> {
    const active = input.status === PurchaseStatus.Active;
    const saved = await this.m.save(
      PurchaseEntity,
      this.m.create(PurchaseEntity, {
        userId: this.owner(),
        seasonId: input.seasonId,
        supplierId: input.supplierId,
        type: input.type,
        consignmentPercent:
          input.type === GoodsType.Consignment
            ? input.consignmentPercent
            : null,
        status: active ? PurchaseStatus.Active : PurchaseStatus.Draft,
        activatedAt: active ? nowMs() : null,
      }),
    );
    return saved.id;
  }
  async insertLines(
    purchaseId: number,
    lines: readonly PurchaseManifestLine[],
  ): Promise<void> {
    for (const line of lines) {
      if (line.priceMode === "per_box_exact") {
        // Canonical exact per-box basis (2-dec shekels on purchase_line.boxPrice,
        // from the money owner's price migration). Integer agorot convert exactly.
        await this.m.save(
          PurchaseLineEntity,
          this.m.create(PurchaseLineEntity, {
            userId: this.owner(),
            purchaseId,
            productId: line.productId,
            boxCount: line.boxCount,
            itemsPerBox: line.itemsPerBox,
            unitCost: null,
            boxPrice: (line.boxPriceCents as number) / 100,
          }),
        );
      } else {
        await this.m.save(
          PurchaseLineEntity,
          this.m.create(PurchaseLineEntity, {
            userId: this.owner(),
            purchaseId,
            productId: line.productId,
            boxCount: line.boxCount,
            itemsPerBox: line.itemsPerBox,
            unitCost: line.unitCost,
          }),
        );
      }
    }
  }
  async putReceipt(receipt: PurchaseCommitReceipt): Promise<void> {
    await this.m.query(
      `INSERT INTO assistant_lane_receipt (owner, conversation, draft, lane, fingerprint, receipt, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (owner,conversation,draft) DO NOTHING`,
      [
        receipt.ownerId,
        receipt.conversationId,
        receipt.draftId,
        "purchase",
        receipt.fingerprint,
        JSON.stringify(receipt),
        nowMs(),
      ],
    );
  }
}

export class TypeOrmPurchaseCommitStore implements PurchaseCommitStore {
  constructor(private readonly ds: DataSource) {}
  transaction<T>(fn: (tx: PurchaseCommitTx) => Promise<T>): Promise<T> {
    return this.ds.transaction(async (m) =>
      fn(new TypeOrmPurchaseCommitTx(m)),
    );
  }
  async findReceipt(
    ownerId: number,
    conversationId: number,
    draftId: string,
  ): Promise<PurchaseCommitReceipt | undefined> {
    const [row] = await this.ds.query(
      `SELECT receipt FROM assistant_lane_receipt
       WHERE owner=$1 AND conversation=$2 AND draft=$3 AND lane='purchase'`,
      [ownerId, conversationId, draftId],
    );
    return row?.receipt as PurchaseCommitReceipt | undefined;
  }
}
