import { Column, Entity, Index, PrimaryGeneratedColumn, ValueTransformer } from 'typeorm';
import { UserRole } from '@seasonal-manager/shared-types';

/** Epoch milliseconds. node-pg returns bigint columns as strings, so read back as numbers. */
const ms: ValueTransformer = {
  to: (v?: number | null) => v,
  from: (v?: string | null) => (v === null || v === undefined ? v : Number(v)),
};

/** Mirrors the app DB's app_user columns exactly (AddUsers1731700000000); ids are copied as-is by the migration script. */
@Entity('app_user')
export class SecurityUserEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Column({ unique: true }) email!: string;
  @Column({ type: 'varchar', length: 100, nullable: true }) name!: string | null;
  @Column() passwordHash!: string;
  @Column({ default: 0 }) failedAttempts!: number;
  @Column({ type: 'bigint', nullable: true, transformer: ms }) lockedUntil?: number | null;
  @Column({ type: 'bigint', transformer: ms, default: () => `FLOOR(EXTRACT(EPOCH FROM now())*1000)::bigint` }) createdAt!: number;
  /** Only admins may create further users. Elevated by migration/ops, never through the request body. */
  @Column({ type: 'varchar', default: 'user' }) role!: UserRole;
  /** Admin-created users must replace the temporary password before any other API call. */
  @Column({ type: 'boolean', default: false }) mustChangePassword!: boolean;
}

/** Opaque revocable sessions. Only the sha256 of the token is stored; the raw token exists only in the user's cookie. */
@Entity('auth_session')
export class AuthSessionEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Index() @Column({ unique: true }) tokenHash!: string;
  @Index() @Column() userId!: number;
  @Column({ type: 'bigint', transformer: ms, default: () => `FLOOR(EXTRACT(EPOCH FROM now())*1000)::bigint` }) createdAt!: number;
  @Column({ type: 'bigint', transformer: ms }) expiresAt!: number;
  @Column({ type: 'bigint', nullable: true, transformer: ms }) revokedAt?: number | null;
}

/** Operational flags readable by every running instance (e.g. freeze=true blocks signup/login during cutover). */
@Entity('auth_control')
export class AuthControlEntity {
  @Column({ primary: true }) key!: string;
  @Column() value!: string;
}

/** Single-use record for legacy HMAC session exchange. The row remembers WHICH session token the
    exchange minted: a logout can then close the legacy token that spawned the session, and racing
    same-cookie requests reuse the same outcome instead of 401ing. */
@Entity('legacy_exchange')
export class LegacyExchangeEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Column({ unique: true }) legacyTokenHash!: string;
  @Column() userId!: number;
  @Column() sessionTokenHash!: string;
  @Column({ type: 'bigint', transformer: ms, default: () => `FLOOR(EXTRACT(EPOCH FROM now())*1000)::bigint` }) exchangedAt!: number;
  /** Set when the minted session was revoked (logout): the legacy token is dead from that moment. */
  @Column({ type: 'bigint', nullable: true, transformer: ms }) closedAt?: number | null;
}

export const ALL_SECURITY_ENTITIES = [SecurityUserEntity, AuthSessionEntity, AuthControlEntity, LegacyExchangeEntity];
