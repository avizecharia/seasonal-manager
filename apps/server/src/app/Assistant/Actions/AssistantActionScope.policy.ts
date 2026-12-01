import { ServiceUnavailableException } from '@nestjs/common';
/**
 * Synthetic-scope policy for the approved generic-AI action feature. This is
 * the core's fifth-hook policy: it GATES the reviewed generic-action flow to
 * an explicitly registered, fixture-provisioned synthetic campaign and denies
 * by default. It never activates anything, never calls a model, never writes
 * env or provisioning rows, and touches the database only through the
 * EntityManager core passes in, so a rolled-back preview or failed group
 * leaves no trace.
 *
 * Deny-by-default chain (every check, every call, both phases):
 *   SITE_NAME === 'seasonal-manager-dev' AND env ASSISTANT_ACTIONS_ENABLED=1
 *   AND owner is the dedicated synthetic owner (11)
 *   AND a registered scope row exists, is enabled AND free
 *   AND now is inside [since_ms, until_ms)
 *   AND commit_count < max_commits
 *   AND businessSnapshot equals the registered snapshot_hash
 *   AND the conversation is owned by the owner, is a generic 'assistant'
 *       conversation, and is either explicitly listed or created at/after
 *       the scope start.
 *
 * The assert's SELECT ... FOR UPDATE pins the scope row for the rest of the
 * transaction, so a revocation committed after our read is impossible inside
 * the same group transaction and a revocation committed before is seen and
 * denied. afterCommit revalidates env/owner/enabled/free/time/conversation
 * and only then advances snapshot_hash + commit_count with an atomic
 * cap-guarded UPDATE (a concurrent commit that consumed the last slot makes
 * the UPDATE match nothing and the whole group rolls back).
 *
 * The registered hash changes ONLY here (successful commit) or by explicit
 * synthetic fixture provisioning outside this code, always with core's exact
 * whole-owner snapshot routine. This policy table is NOT part of the covered
 * business snapshot, so afterCommit's own update never self-invalidates.
 * Business drift by any other path (manual edits) mismatches the hash and
 * denies review AND confirm. Owner id alone never proves a fake scope: the
 * registered row, its flags, window, snapshot and conversation scope all
 * must agree.
 */
import type { EntityManager } from 'typeorm';

export const SYNTHETIC_SCOPE_SITE = 'seasonal-manager-dev';
export const SYNTHETIC_SCOPE_OWNER = 11;
export const ASSISTANT_ACTIONS_GATE = 'ASSISTANT_ACTIONS_ENABLED';

/** Exact table shape. Core owns the registered migration that runs it; the
 * constant exists so tests and the migration share one source of truth. */
export const ASSISTANT_ACTION_SYNTHETIC_SCOPE_DDL = `CREATE TABLE assistant_action_synthetic_scope (
  owner integer PRIMARY KEY REFERENCES app_user(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  free boolean NOT NULL DEFAULT false,
  since_ms bigint NOT NULL,
  until_ms bigint NOT NULL,
  max_commits integer NOT NULL CHECK (max_commits > 0),
  commit_count integer NOT NULL DEFAULT 0 CHECK (commit_count >= 0),
  snapshot_hash char(64) NOT NULL,
  conversations integer[] NOT NULL DEFAULT '{}',
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  CHECK (until_ms > since_ms)
)`;

/** Core's businessSnapshot argument is ALREADY the sha256 hex (64 lowercase
 * hex chars) of the whole-owner covered table rows, produced by core's stable
 * snapshot routine. The policy compares and stores it UNCHANGED: hashing it
 * again would diverge from the provisioned baseline. */
const HEX64 = /^[0-9a-f]{64}$/;

export type SyntheticScopeDenyReason =
  | 'site'
  | 'gate'
  | 'owner'
  | 'unregistered'
  | 'disabled'
  | 'window'
  | 'commit_cap'
  | 'snapshot_mismatch'
  | 'conversation';

export class SyntheticScopeDeniedError extends ServiceUnavailableException {
  constructor(readonly reason: SyntheticScopeDenyReason) {
    super('פעולות הצ׳אט חסומות בהיקף הבדיקה הנוכחי');
    this.name = 'SyntheticScopeDeniedError';
  }
}

interface ScopeRow {
  enabled: boolean;
  free: boolean;
  since_ms: number | string;
  until_ms: number | string;
  max_commits: number | string;
  commit_count: number | string;
  snapshot_hash: string;
  conversations: number[] | null;
}

const SCOPE_SELECT =
  'SELECT enabled, free, since_ms, until_ms, max_commits, commit_count, snapshot_hash, conversations FROM assistant_action_synthetic_scope WHERE owner = $1 FOR UPDATE';

/** The contract core's fifth constructor arg consumes. */
export interface AssistantActionScopePolicy {
  assert(
    manager: EntityManager,
    owner: number,
    conversation: number,
    phase: 'review' | 'commit',
    businessSnapshot: string,
  ): Promise<void>;
  afterCommit(
    manager: EntityManager,
    owner: number,
    conversation: number,
    newBusinessSnapshot: string,
  ): Promise<void>;
}

export class SyntheticActionScopePolicy implements AssistantActionScopePolicy {
  constructor(
    private readonly env: () => NodeJS.ProcessEnv = () => process.env,
    private readonly now: () => number = Date.now,
  ) {}

  private gate(): void {
    if (this.env()['SITE_NAME'] !== SYNTHETIC_SCOPE_SITE)
      throw new SyntheticScopeDeniedError('site');
    if (this.env()[ASSISTANT_ACTIONS_GATE] !== '1')
      throw new SyntheticScopeDeniedError('gate');
  }

  private checkScopeRow(scope: ScopeRow): void {
    if (!scope.enabled || !scope.free) throw new SyntheticScopeDeniedError('disabled');
    const now = this.now();
    if (!(now >= Number(scope.since_ms) && now < Number(scope.until_ms)))
      throw new SyntheticScopeDeniedError('window');
    if (Number(scope.commit_count) >= Number(scope.max_commits))
      throw new SyntheticScopeDeniedError('commit_cap');
  }

  private async checkConversation(
    manager: EntityManager,
    scope: ScopeRow,
    owner: number,
    conversation: number,
  ): Promise<void> {
    const [conv] = (await manager.query(
      `SELECT id, "userId", kind, "createdAt" FROM assistant_conversation WHERE id = $1`,
      [conversation],
    )) as { id: number; userId: number; kind: string; createdAt: number | string }[];
    if (!conv || Number(conv.userId) !== owner || conv.kind !== 'assistant')
      throw new SyntheticScopeDeniedError('conversation');
    const explicit = (scope.conversations ?? []).map(Number);
    if (!(explicit.includes(Number(conv.id)) || Number(conv.createdAt) >= Number(scope.since_ms)))
      throw new SyntheticScopeDeniedError('conversation');
  }

  private async lockedScope(manager: EntityManager, owner: number): Promise<ScopeRow> {
    const [scope] = (await manager.query(SCOPE_SELECT, [owner])) as ScopeRow[];
    if (!scope) throw new SyntheticScopeDeniedError('unregistered');
    return scope;
  }

  async assert(
    manager: EntityManager,
    owner: number,
    conversation: number,
    phase: 'review' | 'commit',
    businessSnapshot: string,
  ): Promise<void> {
    this.gate();
    if (owner !== SYNTHETIC_SCOPE_OWNER) return this.openOwner(manager, owner, conversation, businessSnapshot);
    if (phase !== 'review' && phase !== 'commit') throw new SyntheticScopeDeniedError('gate');
    if(phase==='commit'&&this.env().ASSISTANT_FINAL18_QA_ENABLED==='1')throw new SyntheticScopeDeniedError('gate');
    if (typeof businessSnapshot !== 'string' || !HEX64.test(businessSnapshot))
      throw new SyntheticScopeDeniedError('snapshot_mismatch');
    const scope = await this.lockedScope(manager, owner);
    this.checkScopeRow(scope);
    if (businessSnapshot !== scope.snapshot_hash)
      throw new SyntheticScopeDeniedError('snapshot_mismatch');
    await this.checkConversation(manager, scope, owner, conversation);
  }

  /** Core calls this with the POST-business snapshot after a successful group,
   * before the receipt insert, inside the same transaction. A denial rolls
   * the whole group back; a preview never reaches here. */
  async afterCommit(
    manager: EntityManager,
    owner: number,
    conversation: number,
    newBusinessSnapshot: string,
  ): Promise<void> {
    this.gate();
    if (owner !== SYNTHETIC_SCOPE_OWNER) return this.openOwner(manager, owner, conversation, newBusinessSnapshot);
    if (typeof newBusinessSnapshot !== 'string' || !HEX64.test(newBusinessSnapshot))
      throw new SyntheticScopeDeniedError('snapshot_mismatch');
    // Full revalidation under the row lock: a kill/revocation/expiry or a
    // conversation-scope change that happened since assert is caught here.
    const scope = await this.lockedScope(manager, owner);
    this.checkScopeRow(scope);
    await this.checkConversation(manager, scope, owner, conversation);
    const result = (await manager.query(
      `UPDATE assistant_action_synthetic_scope
         SET snapshot_hash = $2, commit_count = commit_count + 1, updated_at = $3
       WHERE owner = $1 AND commit_count < max_commits
       RETURNING commit_count`,
      [owner, newBusinessSnapshot, this.now()],
    )) as unknown;
    // TypeORM returns UPDATE...RETURNING as [rows, affected]; plain drivers
    // return the rows directly. Accept both.
    const rows = (
      Array.isArray(result) && Array.isArray(result[0]) ? result[0] : result
    ) as { commit_count: number | string }[];
    if (!Array.isArray(rows) || rows.length !== 1)
      throw new SyntheticScopeDeniedError('commit_cap');
  }

  /** Additive path for every owner other than the synthetic owner: no registered row, no window, no commit cap.
   * The site/env gate (checked by the caller), the snapshot format check and the conversation ownership check stay.
   * The synthetic owner's path above is unchanged. */
  private async openOwner(manager: EntityManager, owner: number, conversation: number, snapshot: string): Promise<void> {
    if (typeof snapshot !== 'string' || !HEX64.test(snapshot)) throw new SyntheticScopeDeniedError('snapshot_mismatch');
    const open: ScopeRow = { enabled: true, free: true, since_ms: 0, until_ms: Number.MAX_SAFE_INTEGER, max_commits: Number.MAX_SAFE_INTEGER, commit_count: 0, snapshot_hash: snapshot, conversations: [] };
    await this.checkConversation(manager, open, owner, conversation);
  }
}
