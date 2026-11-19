import { randomUUID } from "crypto";
import { DataSource } from "typeorm";
import { SaleEntity } from "../../entities/entities";
import { SaleService } from "../../Transactions/Sale/Service/Sale.servise";
import { SaleDal, SaleTx } from "../../Transactions/Sale/Dal/Sale.dal";
import { currentUserId } from "../../Shared/Tenant/Tenant.helpers";
import {
  LocalSyntheticPreflight,
  PreflightManifest,
} from "./local-synthetic-preflight";

/** Disposable-schema experiment ONLY. No application imports, route, migration or gate.
 * Both prototype commits and competing writers must honor box-row locks.
 * This is not an authorization mechanism or production-ready sales implementation.
 */
export class LocalSyntheticCommit {
  constructor(
    private readonly ds: DataSource,
    private readonly preflight: LocalSyntheticPreflight,
  ) {}
  private static assertDisposable(ds: DataSource) {
    const options = (ds.options as { extra?: { options?: string } }).extra
      ?.options;
    const schema = options?.match(
      /^-c search_path=(preflight_[0-9]+_[0-9]+)$/,
    )?.[1];
    if (
      process.env["NODE_ENV"] !== "test" ||
      !schema ||
      !/^preflight_[0-9]+_[0-9]+$/.test(schema)
    )
      throw new Error("disposable_test_schema_required");
  }
  static async install(ds: DataSource) {
    this.assertDisposable(ds);
    await ds.query(`CREATE TABLE local_test_confirmation (
      id uuid PRIMARY KEY, owner integer NOT NULL, manifest jsonb NOT NULL,
      expires bigint NOT NULL, receipt jsonb
    )`);
    await ds.query(`CREATE TABLE local_test_receipt (
      id uuid PRIMARY KEY, owner integer NOT NULL, conversation integer NOT NULL,
      draft text NOT NULL, revision integer NOT NULL, receipt jsonb NOT NULL,
      UNIQUE(owner,conversation,draft)
    )`);
  }
  async recover(conversationId: number) {
    LocalSyntheticCommit.assertDisposable(this.ds);
    const owner = currentUserId();
    const [receipt] = await this.ds.query(
      "SELECT receipt FROM local_test_receipt WHERE owner=$1 AND conversation=$2",
      [owner, conversationId],
    );
    if (receipt) return { receipt: receipt.receipt };
    const [row] = await this.ds.query(
      `SELECT id,manifest,expires FROM local_test_confirmation WHERE owner=$1 AND (manifest->>'conversationId')::int=$2 ORDER BY expires DESC LIMIT 1`,
      [owner, conversationId],
    );
    return row
      ? {
          pending: {
            id: row.id,
            manifest: row.manifest,
            expires: Number(row.expires),
          },
        }
      : {};
  }
  async issue(manifest: PreflightManifest, ttl = 60000) {
    LocalSyntheticCommit.assertDisposable(this.ds);
    const owner = currentUserId();
    const current = await this.preflight.inspect(
      manifest.conversationId,
      manifest.revision,
      manifest.choice,
    );
    if (
      owner !== manifest.ownerId ||
      JSON.stringify(current) !== JSON.stringify(manifest)
    )
      throw new Error("invalid_manifest");
    const id = randomUUID();
    await this.ds.query(
      "INSERT INTO local_test_confirmation(id,owner,manifest,expires) VALUES($1,$2,$3,$4)",
      [id, owner, JSON.stringify(current), Date.now() + ttl],
    );
    return { id, fingerprint: current.fingerprint };
  }
  async commit(id: string, proof: string, failAfterSales = false) {
    LocalSyntheticCommit.assertDisposable(this.ds);
    const owner = currentUserId();
    return this.ds.transaction("READ COMMITTED", async (m) => {
      const [c] = await m.query(
        "SELECT * FROM local_test_confirmation WHERE id=$1 AND owner=$2 FOR UPDATE",
        [id, owner],
      );
      if (!c || c.manifest.fingerprint !== proof)
        throw new Error("invalid_confirmation");
      // Exact retried request returns the original durable receipt, including after expiry.
      if (c.receipt) return c.receipt;
      if (Number(c.expires) <= Date.now())
        throw new Error("expired_confirmation");
      const manifest = c.manifest as PreflightManifest;
      // Lock server proposal state and all displayed business identities before revalidation.
      await m.query(
        'SELECT id FROM assistant_conversation WHERE id=$1 AND "userId"=$2 FOR UPDATE',
        [manifest.conversationId, owner],
      );
      await m.query(
        'SELECT "conversationId" FROM assistant_order_proposal WHERE "conversationId"=$1 AND "userId"=$2 FOR UPDATE',
        [manifest.conversationId, owner],
      );
      for (const [table, ids] of [
        ["season", [manifest.season.id]],
        ["customer", [manifest.customer.id]],
        ["product", manifest.lines.map((l) => l.productId)],
        ["supplier", manifest.lines.map((l) => l.supplierId)],
      ] as const)
        await m.query(
          `SELECT id FROM ${table} WHERE id=ANY($1) ORDER BY id FOR SHARE`,
          [[...new Set(ids)].sort((a, b) => a - b)],
        );
      const boxIds = manifest.lines
        .flatMap((l) => l.boxIds)
        .sort((a, b) => a - b);
      await m.query(
        "SELECT id FROM box WHERE id=ANY($1) ORDER BY id FOR UPDATE",
        [boxIds],
      );
      await m.query(
        'SELECT id FROM goods_receipt WHERE id IN (SELECT "goodsReceiptId" FROM box WHERE id=ANY($1)) ORDER BY id FOR SHARE',
        [boxIds],
      );
      const current = await this.preflight.inspectInTransaction(
        m,
        manifest.conversationId,
        manifest.revision,
        manifest.choice,
      );
      if (current.fingerprint !== manifest.fingerprint)
        throw new Error("stale_confirmation");
      const saved = await new SaleService(
        new SaleDal(this.ds, this.ds.getRepository(SaleEntity)),
      ).createInTransaction(new SaleTx(m), {
        seasonId: manifest.season.id,
        customerId: manifest.customer.id,
        mode: manifest.choice.mode,
        status: manifest.choice.status,
        lines: manifest.lines.flatMap((line) =>
          line.boxIds.map((boxId) => ({
            boxId,
            overridePrice: line.unitPrice,
          })),
        ),
      });
      const transactionId = saved.transactionId;
      if (failAfterSales) throw new Error("synthetic_failure_after_sales");
      const receipt = {
        id: transactionId,
        confirmationId: id,
        fingerprint: proof,
        saleIds: saved.saleIds,
        boxIds,
        total: manifest.total,
        status: manifest.choice.status,
        seasonId: manifest.season.id,
      };
      await m.query(
        "INSERT INTO local_test_receipt(id,owner,conversation,draft,revision,receipt) VALUES($1,$2,$3,$4,$5,$6)",
        [
          transactionId,
          owner,
          manifest.conversationId,
          manifest.draftId,
          manifest.revision,
          JSON.stringify(receipt),
        ],
      );
      await m.query(
        "UPDATE local_test_confirmation SET receipt=$1 WHERE id=$2",
        [JSON.stringify(receipt), id],
      );
      return receipt;
    });
  }
                               }
