import { DataSource } from "typeorm";
import { runAsUser } from "../../Shared/Tenant/Tenant.helpers";
import {
  BoxEntity,
  CustomerEntity,
  GoodsReceiptEntity,
  ProductCategoryEntity,
  ProductEntity,
  SeasonEntity,
  SupplierEntity,
  UserEntity,
} from "../../entities/entities";
import { GoodsType } from "@seasonal-manager/shared-types";
import { ManagedFixtureBinding } from "./Proposal.fixture";
/** Explicit operations entry, NEVER called on startup or exposed by HTTP.
 * Caller must first verify approval, exact dev DB, and dedicated empty fake tenant.
 * This function checks supplied identity, it cannot establish owner permission. */
export async function installManagedProposalFixture(
  ds: DataSource,
  input: { ownerId: number; expectedEmail: string; fixtureId: string },
) {
  if (
    process.env["SITE_NAME"] !== "seasonal-manager-dev" ||
    process.env["ASSISTANT_SAVE_ENV"] !== "seasonal-manager-dev" ||
    process.env["ASSISTANT_SAVE_ENABLED"] === "1"
  )
    throw Error("dev_gate_off_required");
  if (
    !Number.isSafeInteger(input.ownerId) ||
    input.ownerId < 1 ||
    !input.expectedEmail ||
    !/^\w{8}-\w{4}-4\w{3}-[89ab]\w{3}-\w{12}$/i.test(input.fixtureId)
  )
    throw Error("explicit_fixture_identity_required");
  return runAsUser(input.ownerId, () =>
    ds.transaction(async (m) => {
      await m.query("SELECT pg_advisory_xact_lock($1,$2)", [
        1763600002,
        input.ownerId,
      ]);
      const owner = await m.findOneBy(UserEntity, {
        id: input.ownerId,
        email: input.expectedEmail,
      });
      if (!owner) throw Error("owner_mismatch");
      const [existing] = await m.query(
        "SELECT id,owner,binding,version FROM assistant_fixture_set WHERE owner=$1 OR id=$2",
        [input.ownerId, input.fixtureId],
      );
      if (existing) {
        if (
          existing.id !== input.fixtureId ||
          existing.owner !== input.ownerId ||
          existing.version !== 3
        )
          throw Error("fixture_identity_conflict");
        return {
          id: existing.id,
          created: false,
          binding: existing.binding as ManagedFixtureBinding,
        };
      }
      for (const table of [
        "season",
        "customer",
        "supplier",
        "product",
        "box",
        "sale",
        "purchase",
        "payment",
        "expense",
      ]) {
        const [row] = await m.query(
          `SELECT count(*)::int AS n FROM ${table} WHERE "userId"=$1`,
          [input.ownerId],
        );
        if (row.n) throw Error("dedicated_empty_tenant_required");
      }
      const category = await m.save(ProductCategoryEntity, {
        userId: input.ownerId,
        name: "קטגוריית דמה לאישור הזמנה",
      });
      const season = await m.save(SeasonEntity, {
        userId: input.ownerId,
        categoryId: category.id,
        name: "עונת דמה 2026",
        year: 2026,
        startDate: 1,
        endDate: 2,
        active: true,
      });
      const customer = await m.save(CustomerEntity, {
        userId: input.ownerId,
        name: "לקוח דמה",
      });
      const supplier = await m.save(SupplierEntity, {
        userId: input.ownerId,
        name: "ספק דמה",
      });
      const catalog: ManagedFixtureBinding["catalog"] = {
        seasons: [{ id: season.id, ownerId: input.ownerId, name: season.name }],
        customers: [
          { id: customer.id, ownerId: input.ownerId, name: customer.name },
        ],
        packs: [],
      };
      const packs: ManagedFixtureBinding["packs"] = [];
      for (const [index, price] of [9, 0].entries()) {
        const product = await m.save(ProductEntity, {
          userId: input.ownerId,
          categoryId: category.id,
          supplierId: supplier.id,
          name: index === 0 ? "ענב דמה" : "מוצר דמה אפס",
          grade: "רגיל",
          basePrice: price,
        });
        const goods = await m.save(GoodsReceiptEntity, {
          userId: input.ownerId,
          seasonId: season.id,
          supplierId: supplier.id,
          type: GoodsType.Regular,
          receivedAt: Date.now(),
        });
        const boxes = await m.save(
          BoxEntity,
          [1, 2, 3, 4, 5].map(() => ({
            userId: input.ownerId,
            seasonId: season.id,
            productId: product.id,
            goodsReceiptId: goods.id,
            itemCount: 10,
          })),
        );
        const packId = index + 1;
        packs.push({
          packId,
          productId: product.id,
          supplierId: supplier.id,
          unitsPerCarton: 10,
          boxIds: boxes.map((b) => b.id),
        });
        catalog.packs.push({
          id: packId,
          ownerId: input.ownerId,
          seasonId: season.id,
          productId: product.id,
          product: product.name,
          supplier: supplier.name,
          grade: "רגיל",
          unitsPerCarton: 10,
          unitPrice: price,
          availableCartons: boxes.length,
        });
      }
      const binding: ManagedFixtureBinding = { catalog, packs };
      await m.query(
        "INSERT INTO assistant_fixture_set(id,owner,environment,version,enabled,binding,created_at) VALUES($1,$2,$3,3,false,$4,$5)",
        [
          input.fixtureId,
          input.ownerId,
          "seasonal-manager-dev",
          JSON.stringify(binding),
          Date.now(),
        ],
      );
      return { id: input.fixtureId, created: true, binding };
    }),
  );
}
