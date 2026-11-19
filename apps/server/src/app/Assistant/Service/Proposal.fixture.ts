import {
  Injectable,
  ServiceUnavailableException,
  NotFoundException,
} from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { proposalInterpretWindow } from "../Helpers/GroqProposal.transport";
import { currentUserId } from "../../Shared/Tenant/Tenant.helpers";
import { ProposalCatalog } from "../Helpers/Assistant.order-proposal";
import { ManagedPackBinding } from "./Proposal.preflight";
export interface ManagedFixtureBinding {
  catalog: ProposalCatalog;
  packs: ManagedPackBinding[];
}
export interface ManagedFixture {
  id: string;
  owner: number;
  version: number;
  binding: ManagedFixtureBinding;
  enabled: boolean;
}
@Injectable()
export class ProposalFixtureRegistry {
  constructor(private readonly ds: DataSource) {}
  configured() {
    return !!process.env["ASSISTANT_SAVE_FIXTURE"];
  }
  environment() {
    return (
      process.env["SITE_NAME"] === "seasonal-manager-dev" &&
      process.env["ASSISTANT_SAVE_ENV"] === "seasonal-manager-dev"
    );
  }
  async find(m: EntityManager = this.ds.manager): Promise<ManagedFixture> {
    if (!this.environment())
      throw new ServiceUnavailableException("fake_scope_unavailable");
    const [row] = await m.query(
      "SELECT * FROM assistant_fixture_set WHERE id=$1 AND owner=$2 AND environment=$3 AND version=3" +
        (m.queryRunner?.isTransactionActive ? " FOR SHARE" : ""),
      [
        process.env["ASSISTANT_SAVE_FIXTURE"],
        currentUserId(),
        "seasonal-manager-dev",
      ],
    );
    if (!row) throw new NotFoundException("fake_scope_unavailable");
    const b = row.binding as ManagedFixtureBinding;
    const positive = (v: number) => Number.isSafeInteger(v) && v > 0;
    if (
      !b ||
      !b.catalog ||
      !Array.isArray(b.packs) ||
      b.packs.length < 1 ||
      b.packs.length > 20 ||
      b.catalog.seasons.length !== 1 ||
      b.catalog.customers.length !== 1 ||
      b.catalog.packs.length !== b.packs.length
    )
      throw new ServiceUnavailableException("invalid_fixture");
    if (
      [...b.catalog.seasons, ...b.catalog.customers, ...b.catalog.packs].some(
        (v) => v.ownerId !== row.owner,
      ) ||
      b.packs.some(
        (p) =>
          !positive(p.packId) ||
          !positive(p.productId) ||
          !positive(p.supplierId) ||
          !positive(p.unitsPerCarton) ||
          !Array.isArray(p.boxIds) ||
          !p.boxIds.length ||
          p.boxIds.length > 200 ||
          p.boxIds.some((v) => !positive(v)),
      ) ||
      new Set(b.packs.flatMap((p) => p.boxIds)).size !==
        b.packs.flatMap((p) => p.boxIds).length
    )
      throw new ServiceUnavailableException("invalid_fixture");
    return row;
  }
  active(row: ManagedFixture) {
    const since = Number(process.env["ASSISTANT_SAVE_SINCE"]),
      until = Number(process.env["ASSISTANT_SAVE_UNTIL"]),
      now = Date.now();
    return (
      this.environment() &&
      row.enabled &&
      process.env["ASSISTANT_SAVE_ENABLED"] === "1" &&
      Number.isSafeInteger(since) &&
      Number.isSafeInteger(until) &&
      until > since &&
      until - since <= 1200000 &&
      now >= since &&
      now < until
    );
  }
  async required(m: EntityManager = this.ds.manager) {
    const r = await this.find(m);
    if (!this.active(r))
      throw new ServiceUnavailableException("fake_save_disabled");
    await this.assertExclusive(r, m);
    return r;
  }
  async assertExclusive(r: ManagedFixture, m: EntityManager = this.ds.manager) {
    const b = r.binding,
      owner = currentUserId();
    const [foreign] = await m.query(
      `SELECT
      EXISTS(SELECT 1 FROM season WHERE "userId"=$1 AND NOT(id=ANY($2))) OR
      EXISTS(SELECT 1 FROM customer WHERE "userId"=$1 AND NOT(id=ANY($3))) OR
      EXISTS(SELECT 1 FROM product WHERE "userId"=$1 AND NOT(id=ANY($4))) OR
      EXISTS(SELECT 1 FROM supplier WHERE "userId"=$1 AND NOT(id=ANY($5))) OR
      EXISTS(SELECT 1 FROM box WHERE "userId"=$1 AND NOT(id=ANY($6))) AS present`,
      [
        owner,
        b.catalog.seasons.map((s) => s.id),
        b.catalog.customers.map((c) => c.id),
        b.packs.map((p) => p.productId),
        b.packs.map((p) => p.supplierId),
        b.packs.flatMap((p) => p.boxIds),
      ],
    );
    if (foreign.present)
      throw new ServiceUnavailableException("tenant_not_exclusively_managed");
  }
  source() {
    return {
      version: 3,
      assertDisposable: () => {
        if (!this.environment())
          throw new ServiceUnavailableException("fake_scope_unavailable");
      },
      enabled: async () => {
        try {
          const fixture = await this.find();
          return this.active(fixture) || proposalInterpretWindow(fixture.owner);
        } catch {
          return false;
        }
      },
      catalog: async () => (await this.find()).binding.catalog,
      assertMutable: async (
        m: EntityManager,
        owner: number,
        conversation: number,
      ) => {
        const [r] = await m.query(
          "SELECT id FROM assistant_receipt WHERE owner=$1 AND conversation=$2",
          [owner, conversation],
        );
        if (r) throw new ServiceUnavailableException("proposal_already_saved");
      },
    };
  }
}
