import { EntityManager } from "typeorm";
/** Lock order: owner/conversation advisory transaction lock, conversation row,
 * proposal row, proof/receipt, identity SHARE, sorted boxes UPDATE, receipt SHARE. */
export async function proposalScopeLock(
  m: EntityManager,
  owner: number,
  conversation: number,
) {
  await m.query("SET LOCAL lock_timeout='5s'");
  await m.query("SET LOCAL statement_timeout='15s'");
  await m.query("SELECT pg_advisory_xact_lock($1,$2)", [owner, conversation]);
}
