import { AddProfileName1763900000000 } from './1763900000000-AddProfileName';
import { DataSourceOptions } from 'typeorm';
import { ALL_SECURITY_ENTITIES } from '../entities/entities';
import { InitialSchema1763400000000 } from './1763400000000-InitialSchema';
import { NumericEpochDates1763500001000 } from './1763500001000-NumericEpochDates';
import { AddUserRoles1763600000000 } from './1763600000000-AddUserRoles';

export const SECURITY_MIGRATIONS = [InitialSchema1763400000000, NumericEpochDates1763500001000, AddUserRoles1763600000000, AddProfileName1763900000000];

export function buildSecurityDataSourceOptions(env: NodeJS.ProcessEnv = process.env): DataSourceOptions {
  const common = { type: 'postgres' as const, entities: ALL_SECURITY_ENTITIES, migrations: SECURITY_MIGRATIONS, migrationsRun: true, synchronize: false };
  if (env['DATABASE_URL']) {
    const ssl = env['DB_SSL'] === 'false' ? false : /sslmode=require|neon\.tech/.test(env['DATABASE_URL']) ? { rejectUnauthorized: true } : false;
    return { ...common, url: env['DATABASE_URL'], ssl, extra: env['DB_SCHEMA'] ? { options: `-c search_path=${env['DB_SCHEMA']}` } : undefined };
  }
  if (!env['DB_HOST']) {
    throw new Error('חסרה הגדרת מסד נתונים לשרת האבטחה: הגדירו DATABASE_URL או DB_HOST');
  }
  return {
    ...common,
    host: env['DB_HOST'],
    port: Number(env['DB_PORT'] ?? 5432),
    username: env['DB_USER'],
    password: env['DB_PASSWORD'],
    database: env['DB_NAME'] ?? 'seasonal_security',
    extra: env['DB_SCHEMA'] ? { options: `-c search_path=${env['DB_SCHEMA']}` } : undefined,
  };
}

