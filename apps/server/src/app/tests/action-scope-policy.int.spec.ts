/**
 * Synthetic action scope policy - real-DB integration tests.
 * Runs inside the full migration schema. The policy table is registered via
 * the policy's own exported DDL (same statement core's migration runs), then
 * each suite provisions an isolated synthetic owner with explicit baseline
 * hashes (64-hex, as core's snapshot routine produces) and removes only what
 * it created - nothing outside these suites is touched.
 *
 * Run: node apps/server/src/app/tests/browser/run-purchase-commit-local.mjs apps/server/src/app/tests/action-scope-policy.int.spec.ts
 */

import { DataSource, EntityManager } from 'typeorm';
import { buildDataSourceOptions } from '../database/data-source';
import {
  ASSISTANT_ACTION_SYNTHETIC_SCOPE_DDL,
  SyntheticActionScopePolicy,
  SyntheticScopeDeniedError,
} from '../Assistant/Actions/AssistantActionScope.policy';
import { seedFixtures } from './fixtures';

const OWNER = 11;
const OTHER_OWNER = 12;
const SINCE = 1_763_900_000_000;
const UNTIL = 1_763_999_000_000;
const NOW = SINCE + 60_000;

// Snapshot arguments are already core-hashed 64-hex strings; fixtures use
// distinct letters per scenario.
const H = (ch: string) => ch.repeat(64);

let ds: DataSource,root:DataSource;const schema='syntheticscope_'+Date.now();
const policy = new SyntheticActionScopePolicy(
  () =>
    ({
      SITE_NAME: 'seasonal-manager-dev',
      ASSISTANT_ACTIONS_ENABLED: '1',
    }) as NodeJS.ProcessEnv,
  () => NOW,
);

const deny = async (fn: () => Promise<void>, reason: string) => {
  await expect(fn()).rejects.toBeInstanceOf(SyntheticScopeDeniedError);
  await expect(fn()).rejects.toMatchObject({ reason });
};

/** Insert the committed app_user prerequisite, then seed the shared fixture
 * baseline (seedFixtures commits in its own transaction, so prerequisite
 * users must be committed first). Scope/conversation rows are committed and
 * removed explicitly in afterAll - only what this file created. */
const seedOwner = async () => {
  await ds.query(
    `INSERT INTO app_user (id, email, "passwordHash")
     VALUES ($1, 'scope-owner@seasonal.local', '!'), ($2, 'scope-other@seasonal.local', '!')
     ON CONFLICT (id) DO NOTHING`,
    [OWNER, OTHER_OWNER],
  );
  await seedFixtures(ds, OWNER);
};

const scope = async (
  m: EntityManager,
  owner: number,
  over: Record<string, unknown> = {},
) => {
  const row = {
    enabled: true,
    free: true,
    since_ms: SINCE,
    until_ms: UNTIL,
    max_commits: 2,
    commit_count: 0,
    snapshot_hash: H('a'),
    conversations: [],
    ...over,
  };
  await m.query(
    `INSERT INTO assistant_action_synthetic_scope
       (owner, enabled, free, since_ms, until_ms, max_commits, commit_count, snapshot_hash, conversations, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,${NOW},${NOW})`,
    [
      owner,
      row.enabled,
      row.free,
      row.since_ms,
      row.until_ms,
      row.max_commits,
      row.commit_count,
      row.snapshot_hash,
      row.conversations,
    ],
  );
};

const conversation = async (m: EntityManager, id: number, userId = OWNER, createdMs = NOW - 1000, kind = 'assistant') =>
  m.query(
    `INSERT INTO assistant_conversation (id, "userId", title, "createdAt", "updatedAt", kind)
     VALUES ($1, $2, 'scope-conv', $3, $3, $4)`,
    [id, userId, createdMs, kind],
  );

interface ScopeRow {
  commit_count: number;
  snapshot_hash: string;
  updated_at: number | string;
}
const readScope = (m: EntityManager, owner = OWNER): Promise<ScopeRow> =>
  m
    .query(`SELECT * FROM assistant_action_synthetic_scope WHERE owner = $1`, [owner])
    .then((r: ScopeRow[]) => r[0]);

(process.env.DATABASE_URL?describe:describe.skip)('isolated synthetic policy qualification',()=>{
beforeAll(async () => {
  root=new DataSource({type:'postgres',url:process.env.DATABASE_URL});await root.initialize();await root.query(`CREATE SCHEMA "${schema}"`);
  ds = new DataSource(buildDataSourceOptions({ ...process.env,DB_SCHEMA:schema }));
  await ds.initialize();

  await seedOwner();
});

afterAll(async () => {
  await ds.query(
    `DELETE FROM assistant_action_synthetic_scope WHERE owner IN ($1, $2)`,
    [OWNER, OTHER_OWNER],
  );
  await ds.query(
    `DELETE FROM assistant_conversation WHERE id BETWEEN 501 AND 599 AND "userId" IN ($1, $2)`,
    [OWNER, OTHER_OWNER],
  );

  await ds.destroy();await root.query(`DROP SCHEMA "${schema}" CASCADE`);await root.destroy();
});

describe('synthetic action scope policy (real DB)', () => {
  beforeEach(async () => {
    await ds.query(`DELETE FROM assistant_action_synthetic_scope WHERE owner IN ($1, $2)`, [OWNER, OTHER_OWNER]);
    await ds.query(`DELETE FROM assistant_conversation WHERE id BETWEEN 501 AND 599 AND "userId" IN ($1, $2)`, [OWNER, OTHER_OWNER]);
  });

  it('review+commit pass on a registered matching scope; drift denies both; afterCommit advances hash+count', async () => {
    const m = ds.manager;
    await scope(m, OWNER);
    await conversation(m, 501);
    const before = await readScope(m);

    await policy.assert(m, OWNER, 501, 'review', H('a'));
    await policy.assert(m, OWNER, 501, 'commit', H('a'));

    // Business drift: core recomputes the whole-owner snapshot from the
    // covered tables, so any manual change means the passed hash no longer
    // matches the registered baseline and BOTH phases deny.
    await deny(() => policy.assert(m, OWNER, 501, 'review', H('b')), 'snapshot_mismatch');
    await deny(() => policy.assert(m, OWNER, 501, 'commit', H('b')), 'snapshot_mismatch');

    await policy.afterCommit(m, OWNER, 501, H('c'));
    const after = await readScope(m);
    expect(after.commit_count).toBe(1);
    expect(after.snapshot_hash).toBe(H('c'));
    expect(Number(after.updated_at)).toBeGreaterThanOrEqual(Number(before.updated_at));
    // The old baseline no longer matches; the new one does.
    await deny(() => policy.assert(m, OWNER, 501, 'review', H('a')), 'snapshot_mismatch');
    await policy.assert(m, OWNER, 501, 'review', H('c'));
  });

  it('a rolled-back group commit leaves the scope row untouched', async () => {
    await scope(ds.manager, OWNER);
    await conversation(ds.manager, 507);
    const runner = ds.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      await policy.assert(runner.manager, OWNER, 507, 'commit', H('a'));
      await policy.afterCommit(runner.manager, OWNER, 507, H('c'));
      // Core inserts the receipt in this same transaction; a later failure
      // rolls everything back, including the scope advance:
      throw new Error('simulated receipt failure');
    } catch {
      await runner.rollbackTransaction();
    } finally {
      await runner.release();
    }
    const s = await readScope(ds.manager);
    expect(s.commit_count).toBe(0);
    expect(s.snapshot_hash).toBe(H('a'));
  });

  it('revocation, expiry and cap deny assert AND afterCommit', async () => {
    const m = ds.manager;
    await scope(m, OWNER, { commit_count: 1 });
    await conversation(m, 502);

    // Revocation (mid-operation kill): revalidation in both hooks denies.
    await m.query(`UPDATE assistant_action_synthetic_scope SET enabled = false WHERE owner = $1`, [OWNER]);
    await deny(() => policy.assert(m, OWNER, 502, 'review', H('a')), 'disabled');
    await deny(() => policy.afterCommit(m, OWNER, 502, H('c')), 'disabled');
    await m.query(`UPDATE assistant_action_synthetic_scope SET enabled = true WHERE owner = $1`, [OWNER]);

    // Expiry between assert and afterCommit is caught by revalidation.
    await policy.assert(m, OWNER, 502, 'commit', H('a'));
    await m.query(`UPDATE assistant_action_synthetic_scope SET until_ms = $1 WHERE owner = $2`, [NOW, OWNER]);
    await deny(() => policy.afterCommit(m, OWNER, 502, H('c')), 'window');
    await m.query(`UPDATE assistant_action_synthetic_scope SET until_ms = $1 WHERE owner = $2`, [UNTIL, OWNER]);

    // Cap: one slot left; afterCommit takes it, everything after is denied.
    await policy.afterCommit(m, OWNER, 502, H('d'));
    await deny(() => policy.assert(m, OWNER, 502, 'review', H('d')), 'commit_cap');
    await deny(() => policy.afterCommit(m, OWNER, 502, H('e')), 'commit_cap');
    const s = await readScope(m);
    expect(s.commit_count).toBe(2);
    expect(s.snapshot_hash).toBe(H('d'));
  });

  it('conversation scope rules are enforced with real rows', async () => {
    const m = ds.manager;
    await scope(m, OWNER, { conversations: [503] });
    await conversation(m, 503, OWNER, SINCE - 5000); // created before scope start
    await conversation(m, 504, OTHER_OWNER); // owned by someone else
    await conversation(m, 505, OWNER, NOW - 1000, 'order_proposal'); // wrong kind

    // Explicitly registered id passes even though it predates the scope.
    await policy.assert(m, OWNER, 503, 'review', H('a'));
    await deny(() => policy.assert(m, OWNER, 504, 'review', H('a')), 'conversation');
    await deny(() => policy.assert(m, OWNER, 505, 'review', H('a')), 'conversation');
    await deny(() => policy.assert(m, OWNER, 599, 'review', H('a')), 'conversation');
    // Owner mismatch on the policy itself is denied before any lookup.
    await deny(() => policy.assert(m, OTHER_OWNER, 503, 'review', H('a')), 'owner');
  });

  it('unregistered owner is denied', async () => {
    const m = ds.manager;
    await conversation(m, 506);
    await deny(() => policy.assert(m, OWNER, 506, 'review', H('a')), 'unregistered');
    await deny(() => policy.afterCommit(m, OWNER, 506, H('b')), 'unregistered');
  });
});

});
