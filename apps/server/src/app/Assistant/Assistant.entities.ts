import { Column, Entity, Index, PrimaryColumn, PrimaryGeneratedColumn, ValueTransformer } from 'typeorm';

/** Epoch milliseconds stored as bigint; read back as a JS number. */
const ms: ValueTransformer = {
  to: (v?: number | null) => v,
  from: (v?: string | null) => (v === null || v === undefined ? v : Number(v)),
};

@Entity('assistant_conversation')
export class AssistantConversationEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Column({ type: 'varchar', length: 24, default: 'assistant' }) kind!: 'assistant' | 'order_proposal' | 'customer_proposal' | 'supplier_proposal' | 'purchase_proposal';
  @Column() userId!: number;
  @Column({ type: 'varchar', length: 80, default: '' }) title!: string;
  @Column({ type: 'bigint', transformer: ms }) createdAt!: number;
  @Column({ type: 'bigint', transformer: ms }) updatedAt!: number;
}

@Entity('assistant_message')
@Index(['conversationId', 'clientMessageId', 'role'], { unique: true })
export class AssistantMessageEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Column() userId!: number;
  @Column() conversationId!: number;
  @Column({ type: 'varchar', length: 16 }) role!: 'user' | 'assistant';
  @Column({ type: 'text' }) content!: string;
  @Column({ type: 'uuid' }) clientMessageId!: string;
  @Column({ type: 'bigint', transformer: ms }) createdAt!: number;
  /** What the model gets to see of an assistant answer: data values are replaced by ref markers. Null on older rows. */
  @Column({ type: 'text', nullable: true }) providerContent!: string | null;
}

/** Marks a turn whose engine call is running, so a retry or double click cannot start a second upstream call. */
@Entity('assistant_turn_claim')
export class AssistantTurnClaimEntity {
  @PrimaryColumn() conversationId!: number;
  @PrimaryColumn({ type: 'uuid' }) clientMessageId!: string;
  @Column() userId!: number;
  @Column({ type: 'bigint', transformer: ms }) claimedAt!: number;
  @Column({ type: 'uuid' }) ownerToken!: string;
}

/**
 * Every model call reserves its worst-case tokens here before it is made. The row is settled to the provider's real count,
 * or stays reserved if the call failed, so the free-tier limits hold even when requests run in parallel or crash.
 */
@Entity('assistant_token_ledger')
@Index(['atMs'])
export class AssistantTokenLedgerEntity {
  @PrimaryGeneratedColumn() id!: number;
  @Column({ type: 'bigint', transformer: ms }) atMs!: number;
  @Column() reserved!: number;
  @Column({ type: 'int', nullable: true }) actual!: number | null;
  @Column({ type: 'varchar', length: 16 }) state!: 'reserved' | 'done' | 'failed';
  @Column({ type: 'bigint', nullable: true, transformer: ms }) blockedUntilMs!: number | null;
}

export const ASSISTANT_ENTITIES = [AssistantConversationEntity, AssistantMessageEntity, AssistantTurnClaimEntity, AssistantTokenLedgerEntity];
