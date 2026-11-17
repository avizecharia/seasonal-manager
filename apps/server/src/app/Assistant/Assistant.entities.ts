import { Column, Entity, Index, PrimaryColumn, PrimaryGeneratedColumn, ValueTransformer } from 'typeorm';

/** Epoch milliseconds stored as bigint; read back as a JS number. */
const ms: ValueTransformer = {
  to: (v?: number | null) => v,
  from: (v?: string | null) => (v === null || v === undefined ? v : Number(v)),
};

@Entity('assistant_conversation')
export class AssistantConversationEntity {
  @PrimaryGeneratedColumn() id!: number;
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

export const ASSISTANT_ENTITIES = [AssistantConversationEntity, AssistantMessageEntity, AssistantTurnClaimEntity];
