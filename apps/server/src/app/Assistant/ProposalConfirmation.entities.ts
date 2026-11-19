import { Column, Entity, PrimaryColumn } from "typeorm";
import type {
  ProposalSaveAction,
  ProposalSaveReceipt,
} from "@seasonal-manager/shared-types";
import type { ManagedFixtureBinding } from "./Service/Proposal.fixture";
import type { PreflightManifest } from "./Service/Proposal.preflight";
@Entity("assistant_fixture_set")
export class ProposalFixtureEntity {
  @PrimaryColumn("uuid") id!: string;
  @Column("integer") owner!: number;
  @Column("text") environment!: string;
  @Column("integer") version!: number;
  @Column("boolean") enabled!: boolean;
  @Column("jsonb") binding!: ManagedFixtureBinding;
  @Column("bigint") created_at!: string;
}
@Entity("assistant_confirmation")
export class ProposalConfirmationEntity {
  @PrimaryColumn("uuid") id!: string;
  @Column("integer") owner!: number;
  @Column("uuid") fixture!: string;
  @Column("integer") conversation!: number;
  @Column("uuid") draft!: string;
  @Column("integer") revision!: number;
  @Column("text") action!: ProposalSaveAction;
  @Column({ type: "char", length: 64 }) fingerprint!: string;
  @Column("jsonb") manifest!: PreflightManifest | Record<string, never>;
  @Column("bigint") expires!: string;
  @Column("bigint") created_at!: string;
  @Column({ type: "uuid", nullable: true }) receipt!: string | null;
}
@Entity("assistant_receipt")
export class ProposalReceiptEntity {
  @PrimaryColumn("uuid") id!: string;
  @Column("integer") owner!: number;
  @Column("uuid") fixture!: string;
  @Column("integer") conversation!: number;
  @Column("uuid") draft!: string;
  @Column("integer") revision!: number;
  @Column("uuid") confirmation!: string;
  @Column({ type: "char", length: 64 }) fingerprint!: string;
  @Column("text") action!: ProposalSaveAction;
  @Column("jsonb") result!: ProposalSaveReceipt;
  @Column("bigint") created_at!: string;
}
export const PROPOSAL_CONFIRMATION_ENTITIES = [
  ProposalFixtureEntity,
  ProposalConfirmationEntity,
  ProposalReceiptEntity,
];
