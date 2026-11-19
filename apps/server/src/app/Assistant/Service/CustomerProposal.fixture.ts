import { Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { currentUserId } from "../../Shared/Tenant/Tenant.helpers";
import type { CustomerProposalCatalogRow } from "@seasonal-manager/shared-types";
export interface CustomerFixtureBinding { id: number; name: string; archived: boolean; }
@Injectable()
export class CustomerProposalFixture {
  constructor(private readonly ds: DataSource) {}
  configured() { return !!process.env["ASSISTANT_CUSTOMER_FIXTURE"]; }
  environment() {
    return process.env["SITE_NAME"] === "seasonal-manager-dev" &&
      process.env["ASSISTANT_CUSTOMER_ENV"] === "seasonal-manager-dev";
  }
  async find(m: EntityManager = this.ds.manager, expectedFixture?: string) {
    if (!this.environment() || !this.configured()) throw new NotFoundException("customer_scope_unavailable");
    const owner = currentUserId();
    const [row] = await m.query(`SELECT f.*,u.email FROM assistant_customer_fixture f JOIN app_user u ON u.id=f.owner WHERE f.id=$1 AND f.owner=$2 AND f.environment='seasonal-manager-dev' AND f.version=1${m.queryRunner?.isTransactionActive ? ' FOR SHARE OF f,u' : ''}`,
      [process.env["ASSISTANT_CUSTOMER_FIXTURE"], owner]);
    if (!row || row.email !== row.expected_email || (expectedFixture && row.id !== expectedFixture))
      throw new NotFoundException("customer_scope_unavailable");
    const binding = row.binding as CustomerFixtureBinding[];
    if (!Array.isArray(binding) || !binding.length || binding.length > 1000 ||
      new Set(binding.map((b) => b.id)).size !== binding.length ||
      binding.some((b) => !b || Object.keys(b).sort().join(',') !== 'archived,id,name' ||
        !Number.isSafeInteger(b.id) || b.id <= 0 || typeof b.name !== 'string' ||
        !b.name.includes('דמה') || b.name.length > 100 || typeof b.archived !== 'boolean'))
      throw new ServiceUnavailableException("invalid_customer_fixture");
    const rows: { id: number; ownerId: number; name: string; archived: boolean }[] = await m.query(
      'SELECT id,"userId" AS "ownerId",name,("archivedAt" IS NOT NULL) AS archived FROM customer WHERE "userId"=$1 AND id=ANY($2::int[]) ORDER BY id', [owner, binding.map((b) => b.id)]);
    if (rows.length !== binding.length || rows.some((r) => !binding.some((b) => b.id === r.id && b.name === r.name && b.archived === r.archived)))
      throw new ServiceUnavailableException("customer_fixture_drift");
    const catalog: CustomerProposalCatalogRow[] = rows.map(({ ownerId, name, archived }) => ({ ownerId, name, archived }));
    return { id: row.id as string, owner, enabled: row.enabled as boolean, catalog };
  }
  /** Real-data guard: the owner may hold no customer outside the fixture binding. */
  async assertExclusive(f: { owner: number; catalog: unknown[] }, m: EntityManager = this.ds.manager) {
    const [{ n }] = await m.query('SELECT count(*)::int AS n FROM customer WHERE "userId"=$1', [f.owner]);
    if (Number(n) !== f.catalog.length) throw new ServiceUnavailableException("customer_fixture_not_exclusive");
  }
  active(row: { enabled: boolean }) {
    const since = Number(process.env["ASSISTANT_CUSTOMER_SINCE"]), until = Number(process.env["ASSISTANT_CUSTOMER_UNTIL"]), now = Date.now();
    return this.environment() && row.enabled && process.env["ASSISTANT_CUSTOMER_ENABLED"] === '1' &&
      Number.isSafeInteger(since) && Number.isSafeInteger(until) && until > since &&
      until - since <= 1200000 && now >= since && now < until;
  }
}
