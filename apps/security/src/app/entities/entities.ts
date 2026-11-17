import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** Mirrors the app DB's app_user columns exactly (AddUsers1731700000000); ids are copied as-is by the migration script. */
@Entity('app_user')
export class SecurityUserEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Column({ unique: true }) email!: string;
  @Column() passwordHash!: string;
  @Column({ default: 0 }) failedAttempts!: number;
  @Column({ type: 'timestamp', nullable: true }) lockedUntil?: Date | null;
  @Column({ type: 'timestamp', default: () => 'now()' }) createdAt!: Date;
}

/** Opaque revocable sessions. Only the sha256 of the token is stored; the raw token exists only in the user's cookie. */
@Entity('auth_session')
export class AuthSessionEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Index() @Column({ unique: true }) tokenHash!: string;
  @Index() @Column() userId!: number;
  @Column({ type: 'timestamp', default: () => 'now()' }) createdAt!: Date;
  @Column({ type: 'timestamp' }) expiresAt!: Date;
  @Column({ type: 'timestamptz', nullable: true }) revokedAt?: Date | null;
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
  @Column({ type: 'timestamp', default: () => 'now()' }) exchangedAt!: Date;
  /** Set when the minted session was revoked (logout): the legacy token is dead from that moment. */
  @Column({ type: 'timestamp', nullable: true }) closedAt?: Date | null;
}

export const ALL_SECURITY_ENTITIES = [SecurityUserEntity, AuthSessionEntity, AuthControlEntity, LegacyExchangeEntity];
