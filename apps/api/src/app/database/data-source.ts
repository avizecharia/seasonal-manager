import { DataSourceOptions } from 'typeorm';
import { ALL_ENTITIES } from '../entities/entities';
import { InitialSchema1731340800000 } from './1731340800000-InitialSchema';

export const MIGRATIONS = [InitialSchema1731340800000];

/**
 * חיבור למסד. מגדירים DATABASE_URL (למשל מ-Neon) או DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME.
 * אין סיסמאות בקוד: בלי הגדרה השרת נכשל בהפעלה עם הודעה ברורה.
 */
export function buildDataSourceOptions(env: NodeJS.ProcessEnv = process.env): DataSourceOptions {
  const common = { type: 'postgres' as const, entities: ALL_ENTITIES, migrations: MIGRATIONS, migrationsRun: true, synchronize: false };
  if (env['DATABASE_URL']) {
    const ssl = env['DB_SSL'] === 'false' ? false : /sslmode=require|neon\.tech/.test(env['DATABASE_URL']) ? { rejectUnauthorized: true } : false;
    return { ...common, url: env['DATABASE_URL'], ssl, extra: env['DB_SCHEMA'] ? { options: `-c search_path=${env['DB_SCHEMA']}` } : undefined };
  }
  if (!env['DB_HOST']) {
    throw new Error('חסרה הגדרת מסד נתונים: הגדירו DATABASE_URL או DB_HOST (ראו README)');
  }
  return {
    ...common,
    host: env['DB_HOST'],
    port: Number(env['DB_PORT'] ?? 5432),
    username: env['DB_USER'],
    password: env['DB_PASSWORD'],
    database: env['DB_NAME'] ?? 'seasonal',
    extra: env['DB_SCHEMA'] ? { options: `-c search_path=${env['DB_SCHEMA']}` } : undefined,
  };
}
