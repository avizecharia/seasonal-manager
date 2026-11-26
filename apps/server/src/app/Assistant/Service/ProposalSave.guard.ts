import { ConflictException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { proposalScopeLock } from './Proposal.lock';

/** Same owner lock and lock order as AssistantActionCore, then source scope.
 * Hold through the write AND receipt insertion on the caller's transaction. */
export async function proposalSaveLock(m: EntityManager, owner: number, conversation: number) {
  await m.query('SELECT pg_advisory_xact_lock(7311002,$1)', [owner]);
  await m.query('SELECT id FROM app_user WHERE id=$1 FOR UPDATE', [owner]);
  await proposalScopeLock(m, owner, conversation);
}

export async function assertNoActionReceipt(m: EntityManager, owner: number, conversation: number) {
  // Older installations without the canonical action migration cannot contain
  // canonical receipts. Do not change their legacy recovery/save behavior.
  const [schema] = await m.query("SELECT to_regclass('assistant_action_review') AS table");
  if (!schema.table) return;
  const saved = await m.query('SELECT 1 FROM assistant_action_review WHERE owner=$1 AND conversation=$2 AND receipt IS NOT NULL LIMIT 1', [owner, conversation]);
  if (saved.length) throw new ConflictException('source_already_saved');
}

/** PostgreSQL SERIALIZABLE snapshots can precede an advisory-lock wait.
 * Updating this already-locked identity tuple fences a waiting canonical save:
 * its SELECT FOR UPDATE must serialize-fail rather than use pre-save receipts.
 * No identity value is changed. Call only on a new legacy commit, not replay. */
export async function proposalSaveFence(m: EntityManager, owner: number) {
  await m.query('UPDATE app_user SET id=id WHERE id=$1', [owner]);
}
