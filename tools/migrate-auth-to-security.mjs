// Cutover: copy app_user rows from the app DB to the dedicated security DB, preserving ids,
// password hashes and lock states. Mode is a DB flag (auth_control.mode), not env: every
// running instance converges on it. Prints ONLY row counts, booleans and user ids - never
// emails, hashes, tokens or secrets.
//
// All writers (app signup/login, security signup/login, this script) take the same
// pg_advisory_xact_lock on their database. The freeze flag is set and read back INSIDE that
// lock, so freezing first waits for in-flight writers to commit, then atomically turns later
// writers away. No quiescence-window guessing.
//
//   forward:  APP_DATABASE_URL=... SECURITY_DATABASE_URL=... node tools/migrate-auth-to-security.mjs
//             (copies users, leaves freeze=true on the app DB)
//   activate: ... node tools/migrate-auth-to-security.mjs --activate
//             (single atomic flip: mode=remote + freeze=false, after smoke tests pass)
//   rollback: ... node tools/migrate-auth-to-security.mjs --reverse
//   manual:   ... node tools/migrate-auth-to-security.mjs --unfreeze   (emergency only)
// Optional schemas: APP_DB_SCHEMA, SECURITY_DB_SCHEMA.
import { Client } from 'pg';

const LOCK_ID = 872345901; // must match AUTH_WRITE_LOCK_ID in both apps
const MODE = process.argv.includes('--reverse') ? 'reverse'
  : process.argv.includes('--activate') ? 'activate'
  : process.argv.includes('--unfreeze') ? 'unfreeze' : 'forward';

const connect = async (url, schema) => {
  if (!url) throw new Error('missing database url env');
  const client = new Client({ connectionString: url, ssl: /sslmode=require|neon\.tech/.test(url) ? { rejectUnauthorized: true } : false });
  await client.connect();
  if (schema) await client.query(`SET search_path TO "${schema}"`);
  return client;
};

const snapshotUsers = async (client) =>
  (await client.query('SELECT "id", "email", "passwordHash", "failedAttempts", "lockedUntil", "createdAt", "name" FROM "app_user" ORDER BY "id"')).rows;

/** Sets a control row inside the caller's transaction and proves the write by reading it back. */
const setControl = async (client, key, value) => {
  await client.query(`INSERT INTO "auth_control" ("key", "value") VALUES ($1, $2)
                      ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value"`, [key, value]);
  const check = await client.query(`SELECT "value" FROM "auth_control" WHERE "key" = $1`, [key]);
  if (check.rows[0]?.value !== value) throw new Error(`${key}=${value} did not read back`);
};

/** BEGIN + advisory lock: waits for in-flight writers, blocks later ones until COMMIT. */
const beginLocked = async (client) => {
  await client.query('BEGIN');
  await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_ID]);
};

const setSequenceToMax = async (client) => {
  await client.query(`SELECT setval('"app_user_id_seq"', COALESCE((SELECT max("id") FROM "app_user"), 1), true)`);
};

const verifyIdentical = (sourceRows, targetRows) => {
  const byId = new Map(targetRows.map((r) => [r.id, r]));
  return sourceRows.filter((r) => {
    const t = byId.get(r.id);
    return !t || JSON.stringify({ ...t, createdAt: t.createdAt }) !== JSON.stringify({ ...r, createdAt: r.createdAt });
  }).map((r) => r.id);
};

const tenantUserIds = async (client) => {
  const tables = (await client.query(
    `SELECT DISTINCT "table_name" FROM information_schema.columns
     WHERE "column_name" = 'userId' AND "table_schema" = current_schema()
       AND "table_name" NOT IN ('app_user', 'auth_control', 'auth_session', 'legacy_exchange')`)).rows.map((r) => r.table_name);
  const ids = new Set();
  for (const t of tables) {
    for (const row of (await client.query(`SELECT DISTINCT "userId" AS id FROM "${t}"`)).rows) ids.add(row.id);
  }
  return { tables: tables.sort(), ids };
};

const app = await connect(process.env.APP_DATABASE_URL, process.env.APP_DB_SCHEMA);
const security = await connect(process.env.SECURITY_DATABASE_URL, process.env.SECURITY_DB_SCHEMA);

try {
  if (MODE === 'unfreeze') {
    for (const [name, client] of [['app', app], ['security', security]]) {
      await beginLocked(client);
      await setControl(client, 'freeze', 'false');
      await client.query('COMMIT');
      console.log(`${name} DB unfrozen (verified read-back)`);
    }
    console.log('WARNING: mode row untouched - unfreeze alone does not switch auth mode');
    process.exit(0);
  }

  if (MODE === 'activate') {
    // The one atomic user-visible flip: local writes stop and remote mode starts together.
    await beginLocked(app);
    await setControl(app, 'mode', 'remote');
    await setControl(app, 'freeze', 'false');
    await app.query('COMMIT');
    console.log('app DB: mode=remote + freeze=false committed atomically (verified read-back)');
    console.log('NEXT: confirm a real login via the security service, then watch error rates before closing the cutover');
    process.exit(0);
  }

  if (MODE === 'forward') {
    // 1. Freeze local auth writers on the app DB and snapshot under the same lock: every writer
    //    either committed before the snapshot or is blocked and will see freeze=true after it.
    await beginLocked(app);
    await setControl(app, 'freeze', 'true');
    const users = await snapshotUsers(app);
    await app.query('COMMIT');
    console.log(`freeze set on app DB under advisory lock (verified read-back); snapshot: ${users.length} users`);

    // 2. Copy into the security DB inside ONE locked transaction on that DB, verify before commit.
    await beginLocked(security);
    try {
      await setControl(security, 'freeze', 'true');
      for (const u of users) {
        await security.query(
          `INSERT INTO "app_user" ("id", "email", "passwordHash", "failedAttempts", "lockedUntil", "createdAt", "name")
           VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT ("id") DO NOTHING`,
          [u.id, u.email, u.passwordHash, u.failedAttempts, u.lockedUntil, u.createdAt, u.name]);
      }
      const mismatched = verifyIdentical(users, await snapshotUsers(security));
      if (mismatched.length > 0) throw new Error(`target verification failed for user ids: ${mismatched.join(',')}`);
      await setSequenceToMax(security);
      await security.query('COMMIT');
      console.log(`copied+verified ${users.length} users; security sequence aligned; security freeze left ON until --activate`);
    } catch (e) {
      await security.query('ROLLBACK');
      throw e;
    }

    // 3. Keep the app-side allocator safe too (local path survives as rollback).
    await setSequenceToMax(app);

    // 4. Fail-closed: every business userId must exist in the migrated set (auth tables excluded from the scan).
    const { tables, ids } = await tenantUserIds(app);
    const migrated = new Set(users.map((u) => u.id));
    const orphans = [...ids].filter((id) => !migrated.has(id));
    if (orphans.length > 0) throw new Error(`orphan tenant userIds with no migrated user: ${orphans.join(',')} - freeze left ON`);
    console.log(`tenant userId check passed across ${tables.length} tables; orphans=0`);
    console.log('NEXT: smoke-test signup/login against the security service, then run with --activate');
    process.exit(0);
  }

  // reverse: sync users created/changed on the security DB back to the app DB, then local auth resumes.
  for (const [name, client] of [['security', security], ['app', app]]) {
    await beginLocked(client);
    await setControl(client, 'freeze', 'true');
    await client.query('COMMIT');
    console.log(`${name} DB frozen under advisory lock (verified read-back)`);
  }
  await beginLocked(security);
  const users = await snapshotUsers(security);
  await security.query('COMMIT');
  await beginLocked(app);
  try {
    for (const u of users) {
      await app.query(
        `INSERT INTO "app_user" ("id", "email", "passwordHash", "failedAttempts", "lockedUntil", "createdAt", "name")
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT ("id") DO UPDATE SET "email" = EXCLUDED."email", "passwordHash" = EXCLUDED."passwordHash",
           "failedAttempts" = EXCLUDED."failedAttempts", "lockedUntil" = EXCLUDED."lockedUntil", "name" = EXCLUDED."name"`,
        [u.id, u.email, u.passwordHash, u.failedAttempts, u.lockedUntil, u.createdAt, u.name]);
    }
    const mismatched = verifyIdentical(users, await snapshotUsers(app));
    if (mismatched.length > 0) throw new Error(`reverse verification failed for user ids: ${mismatched.join(',')}`);
    await setSequenceToMax(app);
    await setControl(app, 'mode', 'local');
    await setControl(app, 'freeze', 'false');
    await app.query('COMMIT');
    console.log(`reverse-synced+verified ${users.length} users; app DB back to mode=local, unfrozen (verified read-back)`);
  } catch (e) {
    await app.query('ROLLBACK');
    throw e;
  }
  console.log('NOTE: remote sessions do not survive rollback - users log in again. Security DB freeze left ON.');
  process.exit(0);
} catch (e) {
  console.error(`FAILED: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
} finally {
  await app.end().catch(() => undefined);
  await security.end().catch(() => undefined);
        }
