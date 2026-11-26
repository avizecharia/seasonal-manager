import { AddPasswordReset1764000000000 } from './1764000000000-AddPasswordReset';
import { AddPasswordChangedAt1764100000000 } from './1764100000000-AddPasswordChangedAt';
import { AddResetDeliveryOutbox1764200000000 } from './1764200000000-AddResetDeliveryOutbox';
import { AddProfileName1763900000000 } from './1763900000000-AddProfileName';
import { DataSourceOptions } from 'typeorm';
import { ALL_SECURITY_ENTITIES } from '../entities/entities';
import { InitialSchema1763400000000 } from './1763400000000-InitialSchema';
import { NumericEpochDates1763500001000 } from './1763500001000-NumericEpochDates';
import { AddUserRoles1763600000000 } from './1763600000000-AddUserRoles';

export const SECURITY_MIGRATIONS = [InitialSchema1763400000000, NumericEpochDates1763500001000, AddUserRoles1763600000000, AddProfileName1763900000000, AddPasswordReset1764000000000, AddPasswordChangedAt1764100000000, AddResetDeliveryOutbox1764200000000];

/**
 * Hard DB bounds: a stuck statement, lock wait or transaction can never outlive the platform
 * function window - Postgres aborts it, the transaction rolls back, and the outbox's claim
 * fencing makes the next invocation recover. The provider timeout alone cannot enforce this.
 */
const DB_BOUNDS = {
  max: 10,
  connectionTimeoutMillis: 5_000,
  statement_timeout: 10_000,
  lock_timeout: 5_000,
  idle_in_transaction_session_timeout: 15_000,
};

const extraFor = (env: NodeJS.ProcessEnv) => ({ ...DB_BOUNDS, ...(env['DB_SCHEMA'] ? { options: `-c search_path=${env['DB_SCHEMA']}` } : {}) });

export function buildSecurityDataSourceOptions(env: NodeJS.ProcessEnv = process.env): DataSourceOptions {
  const common = { type: 'postgres' as const, entities: ALL_SECURITY_ENTITIES, migrations: SECURITY_MIGRATIONS, migrationsRun: true, synchronize: false };
  if (env['DATABASE_URL']) {
    const ssl = env['DB_SSL'] === 'false' ? false : /sslmode=require|neon\.tech/.test(env['DATABASE_URL']) ? { rejectUnauthorized: true } : false;
    return { ...common, url: env['DATABASE_URL'], ssl, extra: extraFor(env) };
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
    extra: extraFor(env),
  };
}

