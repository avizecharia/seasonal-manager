// מסד PostgreSQL מקומי בלי Docker (לפיתוח בלבד). משתמש ב-embedded-postgres.
// הרצה: npm run db:embedded
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';

const dataDir = new URL('../.pg-data', import.meta.url).pathname;
const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'seasonal',
  password: 'seasonal_dev_only',
  port: Number(process.env.DB_PORT ?? 5432),
  persistent: true,
});
if (!existsSync(dataDir)) await pg.initialise();
await pg.start();
try { await pg.createDatabase('seasonal'); } catch { /* כבר קיים */ }
console.log('PostgreSQL מוכן: postgres://seasonal:***@localhost:' + (process.env.DB_PORT ?? 5432) + '/seasonal');
process.on('SIGINT', async () => { await pg.stop(); process.exit(0); });
process.on('SIGTERM', async () => { await pg.stop(); process.exit(0); });
