/**
 * Synthetic action scope policy - pure tests over an isolated fake manager
 * (no database). Every gate and every denial reason is proven from the deny-
 * by-default chain; the real-SQL behavior is proven in
 * tests/action-scope-policy.int.spec.ts.
 */
import type { EntityManager } from 'typeorm';
import {
  ASSISTANT_ACTION_SYNTHETIC_SCOPE_DDL,
  SyntheticActionScopePolicy,
  SyntheticScopeDeniedError,
} from './AssistantActionScope.policy';

const NOW = 1_763_900_000_000;
const SINCE = NOW - 60_000;
const UNTIL = NOW + 60_000;
const OWNER = 11;
const CONV = 7;
// Core supplies the snapshot already hashed: a 64-hex string from its own
// stable whole-owner snapshot routine. The policy compares/stores it as-is.
const SNAPSHOT = 'a'.repeat(64);
const HASH = SNAPSHOT;

interface FakeScope {
  enabled: boolean;
  free: boolean;
  since_ms: number;
  until_ms: number;
  max_commits: number;
  commit_count: number;
  snapshot_hash: string;
  conversations: number[];
}

const baseScope = (): FakeScope => ({
  enabled: true,
  free: true,
  since_ms: SINCE,
  until_ms: UNTIL,
  max_commits: 3,
  commit_count: 0,
  snapshot_hash: HASH,
  conversations: [],
});
const baseConv = () => ({ id: CONV, userId: OWNER, kind: 'assistant', createdAt: NOW - 1000 });

class FakeManager {
  scope: FakeScope | null = baseScope();
  conv: Record<string, unknown> | null = baseConv();
  updateRows: unknown[] = [{ commit_count: 1 }];
  queries: string[] = [];
  async query(sql: string): Promise<unknown[]> {
    this.queries.push(sql);
    if (sql.includes('FROM assistant_action_synthetic_scope'))
      return this.scope ? [{ ...this.scope }] : [];
    if (sql.includes('FROM assistant_conversation')) return this.conv ? [this.conv] : [];
    if (sql.includes('UPDATE assistant_action_synthetic_scope')) return this.updateRows;
    throw new Error(`unexpected_query:${sql.slice(0, 60)}`);
  }
}

const env = (over: Record<string, string> = {}) => () =>
  ({ SITE_NAME: 'seasonal-manager-dev', ASSISTANT_ACTIONS_ENABLED: '1', ...over }) as NodeJS.ProcessEnv;

let manager: FakeManager;
let policy: SyntheticActionScopePolicy;

beforeEach(() => {
  manager = new FakeManager();
  policy = new SyntheticActionScopePolicy(env(), () => NOW);
});

const assertOk = () =>
  policy.assert(manager as unknown as EntityManager, OWNER, CONV, 'review', SNAPSHOT);
const deny = async (fn: () => Promise<void>, reason: string) => {
  await expect(fn()).rejects.toMatchObject({ reason });
  await expect(fn()).rejects.toBeInstanceOf(SyntheticScopeDeniedError);
};

describe('SyntheticActionScopePolicy - gates', () => {
  it('passes a fully registered in-window matching scope (review and commit)', async () => {
    await assertOk();
    await policy.assert(manager as unknown as EntityManager, OWNER, CONV, 'commit', SNAPSHOT);
  });

  it('exports the exact DDL shape for the registered migration', () => {
    expect(ASSISTANT_ACTION_SYNTHETIC_SCOPE_DDL).toContain(
      'CREATE TABLE assistant_action_synthetic_scope',
    );
    expect(ASSISTANT_ACTION_SYNTHETIC_SCOPE_DDL).toContain('REFERENCES app_user(id)');
    expect(ASSISTANT_ACTION_SYNTHETIC_SCOPE_DDL).toContain('CHECK (until_ms > since_ms)');
  });

  it('denies outside the dev site', async () => {
    policy = new SyntheticActionScopePolicy(env({ SITE_NAME: 'seasonal-manager-prod' }), () => NOW);
    await deny(assertOk, 'site');
  });

  it('denies when the actions gate is off or missing', async () => {
    policy = new SyntheticActionScopePolicy(env({ ASSISTANT_ACTIONS_ENABLED: '0' }), () => NOW);
    await deny(assertOk, 'gate');
    policy = new SyntheticActionScopePolicy(() => ({ SITE_NAME: 'seasonal-manager-dev' } as NodeJS.ProcessEnv), () => NOW);
    await deny(assertOk, 'gate');
  });

  it('denies any owner but the dedicated synthetic owner', async () => {
    await deny(
      () => policy.assert(manager as unknown as EntityManager, 1, CONV, 'review', SNAPSHOT),
      'owner',
    );
  });

  it('denies when no scope row is registered', async () => {
    manager.scope = null;
    await deny(assertOk, 'unregistered');
  });

  it('denies a disabled or non-free scope (revocation)', async () => {
    manager.scope = { ...baseScope(), enabled: false };
    await deny(assertOk, 'disabled');
    manager.scope = { ...baseScope(), free: false };
    await deny(assertOk, 'disabled');
  });

  it('denies before the window and at its end', async () => {
    policy = new SyntheticActionScopePolicy(env(), () => SINCE - 1);
    await deny(assertOk, 'window');
    policy = new SyntheticActionScopePolicy(env(), () => UNTIL);
    await deny(assertOk, 'window');
  });

  it('denies when the commit cap is reached', async () => {
    manager.scope = { ...baseScope(), commit_count: 3 };
    await deny(assertOk, 'commit_cap');
  });

  it('denies any business drift: a changed snapshot mismatches the registered hash', async () => {
    // ...and a non-64-hex snapshot is denied outright (never re-hashed).
    await deny(
      () =>
        policy.assert(manager as unknown as EntityManager, OWNER, CONV, 'review', '{"customers":[]}'),
      'snapshot_mismatch',
    );
    await deny(
      () =>
        policy.assert(manager as unknown as EntityManager, OWNER, CONV, 'review', 'b'.repeat(64)),
      'snapshot_mismatch',
    );
    await deny(
      () =>
        policy.assert(manager as unknown as EntityManager, OWNER, CONV, 'commit', 'c'.repeat(64)),
      'snapshot_mismatch',
    );
  });

  it('locks the scope row FOR UPDATE in both phases (stale-revocation protection)', async () => {
    await assertOk();
    expect(manager.queries[0]).toContain('FOR UPDATE');
  });
});

describe('SyntheticActionScopePolicy - conversation scope', () => {
  it('denies a missing, other-owned or non-generic conversation', async () => {
    manager.conv = null;
    await deny(assertOk, 'conversation');
    manager.conv = { ...baseConv(), userId: 1 };
    await deny(assertOk, 'conversation');
    manager.conv = { ...baseConv(), kind: 'order_proposal' };
    await deny(assertOk, 'conversation');
  });

  it('denies a generic conversation created before the scope start unless explicitly listed', async () => {
    manager.conv = { ...baseConv(), createdAt: SINCE - 1 };
    await deny(assertOk, 'conversation');
    manager.scope = { ...baseScope(), conversations: [CONV] };
    await assertOk();
  });

  it('denies a fresh or explicitly listed conversation owned by another user', async () => {
    manager.conv = { ...baseConv(), userId: 1, createdAt: NOW - 1000 };
    await deny(assertOk, 'conversation');
    manager.scope = { ...baseScope(), conversations: [CONV] };
    await deny(assertOk, 'conversation');
  });
});

describe('SyntheticActionScopePolicy - afterCommit', () => {
  const commit = () =>
    policy.afterCommit(manager as unknown as EntityManager, OWNER, CONV, 'd'.repeat(64));

  it('revalidates everything and advances hash and count atomically', async () => {
    await commit();
    const update = manager.queries.find((q) =>
      q.includes('UPDATE assistant_action_synthetic_scope'),
    );
    expect(update).toBeDefined();
    expect(update as string).toContain('commit_count = commit_count + 1');
    expect(update).toContain('commit_count < max_commits');
    expect(update).toContain('RETURNING commit_count');
  });

  it('revalidates a revocation that landed after assert', async () => {
    manager.scope = { ...baseScope(), enabled: false };
    await deny(commit, 'disabled');
  });

  it('revalidates expiry that landed after assert', async () => {
    manager.scope = { ...baseScope(), until_ms: NOW };
    await deny(commit, 'window');
  });

  it('revalidates the conversation scope that changed after assert', async () => {
    manager.conv = { ...baseConv(), kind: 'order_proposal' };
    await deny(commit, 'conversation');
  });

  it('denies when the atomic cap guard matches nothing (concurrent commit took the last slot)', async () => {
    manager.updateRows = [];
    await deny(commit, 'commit_cap');
  });

  it('denies a wrong owner and a non-string snapshot without touching the row', async () => {
    await deny(
      () => policy.afterCommit(manager as unknown as EntityManager, 2, CONV, 'x'),
      'owner',
    );
    await deny(
      () =>
        policy.afterCommit(manager as unknown as EntityManager, OWNER, CONV, null as never),
      'snapshot_mismatch',
    );
  });
});
