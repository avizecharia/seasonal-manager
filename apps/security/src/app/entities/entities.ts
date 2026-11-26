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
  /** Last credential change (epoch ms). Legacy HMAC tokens minted before this moment are dead:
      they carry at most an issuance time, so a password change must fence them. NULL until the
      first post-cutover change, so pre-existing legacy sessions keep migrating. */
  @Column({ type: 'bigint', nullable: true, transformer: ms }) passwordChangedAt?: number | null;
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

/** Single-use emailed password-reset token. Only the sha256 of the token is stored; the raw token exists only in the emailed link. */
@Entity('password_reset')
export class PasswordResetEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Index() @Column() userId!: number;
  @Index() @Column({ unique: true }) tokenHash!: string;
  @Column({ type: 'bigint', transformer: ms, default: () => `FLOOR(EXTRACT(EPOCH FROM now())*1000)::bigint` }) createdAt!: number;
  @Column({ type: 'bigint', transformer: ms }) expiresAt!: number;
  @Column({ type: 'bigint', nullable: true, transformer: ms }) usedAt?: number | null;
  /** Set once the email carrying this token was actually handed to the provider. */
  @Column({ type: 'bigint', nullable: true, transformer: ms }) sentAt?: number | null;
  /** Audit: which delivery round (of its originating request) minted this token. */
  @Column({ default: 0 }) deliveryAttempts!: number;
  /** The queue row this token was minted for; the drain retires exactly this row's token before minting a replacement. */
  @Column({ type: 'integer', nullable: true }) requestId?: number | null;
}

/**
 * Durable queue of anonymous recovery requests. The forgot endpoint only enqueues a row and
 * answers 204; account lookup, token minting and delivery happen in the internal drain, off the
 * request path, so instance termination can at worst delay an email. Requests carry a TTL:
 * an outage that outlasts it means those requests expire unsent (the user requests again).
 *
 * Crash/ownership model: a drain claims a row by stamping claimedAt AND a fresh claimId; every
 * later transition of that row is fenced on the claimId, so a stale worker whose claim was
 * reclaimed can no longer move the row. activeTokenId links the request to the exact token its
 * current delivery attempt minted, and sendState records the provider outcome explicitly:
 *  - 'prepared'  : token minted, provider not yet answered (a reclaimed 'prepared' row is treated
 *                  as UNCERTAIN - the old token is retired and a fresh one is emailed; a provider
 *                  timeout is never equated with "not sent")
 *  - 'accepted'  : provider accepted the email; a reclaim only finishes bookkeeping (sentAt +
 *                  row deletion) and never re-sends or retires the emailed token
 *  - 'uncertain' : provider call failed or timed out; the linked token stays stored until the
 *                  next attempt retires it atomically with the replacement mint
 */
@Entity('password_reset_request')
export class PasswordResetRequestEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Index() @Column() email!: string;
  @Column({ type: 'bigint', transformer: ms, default: () => `FLOOR(EXTRACT(EPOCH FROM now())*1000)::bigint` }) createdAt!: number;
  /** Request TTL: expired rows are purged (with their linked token retired), never delivered late. */
  @Column({ type: 'bigint', transformer: ms }) expiresAt!: number;
  /** Next time this request may be claimed: immediate for a fresh request, backoff-delayed after a failed attempt. */
  @Index() @Column({ type: 'bigint', transformer: ms, default: () => `FLOOR(EXTRACT(EPOCH FROM now())*1000)::bigint` }) nextAttemptAt!: number;
  /** Set while a drain owns the row; a claim older than the timeout is reclaimed by the next drain. */
  @Column({ type: 'bigint', nullable: true, transformer: ms }) claimedAt?: number | null;
  /** Random owner stamp of the current claim; every row transition is fenced on it. */
  @Column({ type: 'varchar', nullable: true }) claimId?: string | null;
  /** The token row of the current delivery attempt; retired atomically before any replacement. */
  @Column({ type: 'integer', nullable: true }) activeTokenId?: number | null;
  /** 'prepared' | 'accepted' | 'uncertain' - see the class comment. */
  @Column({ type: 'varchar', nullable: true }) sendState?: string | null;
  /** Tokens minted (delivery rounds) for this request; the request is dropped once the budget is spent. */
  @Column({ default: 0 }) attempts!: number;
}

export const ALL_SECURITY_ENTITIES = [SecurityUserEntity, AuthSessionEntity, AuthControlEntity, LegacyExchangeEntity, PasswordResetEntity, PasswordResetRequestEntity];
