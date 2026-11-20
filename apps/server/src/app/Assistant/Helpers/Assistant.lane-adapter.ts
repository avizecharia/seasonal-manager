/**
 * Chat lane adapter contract: how the supplier and purchase lanes plug into the
 * assistant request path WITHOUT patching shared resolver files. The request-path
 * owner registers one adapter per lane; each adapter is self-contained and
 * isolated. Types only - no runtime gate, no endpoint, no shared-code change.
 *
 * Lane lifecycle per user turn (matches the reviewed atomic flow):
 *   1. interpret: untrusted model output (or deterministic fallback) for the turn.
 *   2. apply: pure reducer. Never saves. Revision/idempotency enforced here.
 *   3. preview: review-only snapshot for the client (saved is always false).
 *   4. confirm (explicit final confirmation only): build the manifest, then
 *      commit atomically. A typed "כן"/"שמור" in chat is NOT a confirmation.
 *   5. recover: after any crash, the receipt is the only record of what happened.
 */
import type { ProposalContext } from "@seasonal-manager/shared-types";

export interface LaneTurnResult<State, Preview> {
  state: State;
  preview: Preview;
  outcome: "updated" | "unchanged" | "clarify" | "rejected" | "cancelled";
  reply: string;
}

export interface ChatLaneAdapter<State, Preview, Manifest, Receipt> {
  /** Stable lane id: "supplier" | "purchase" | ... */
  readonly lane: string;
  /** Conversation kind discriminator the lane owns (request-path owner maps it). */
  readonly conversationKind: string;
  newProposal(ctx: ProposalContext): State;
  /** Pure reducer over untrusted interpreter output. Never persists. */
  apply(
    state: State,
    rawInterpretation: unknown,
    text: string,
    expectedRevision: number,
    ctx: ProposalContext,
  ): LaneTurnResult<State, Preview>;
  preview(state: State, ctx: ProposalContext): Preview;
  /** Builds the review/fingerprint manifest from a fully reviewed state.
   * Throws unless the state is complete and consistent (readyForReview). */
  buildManifest(state: State, ctx: ProposalContext, choice: unknown): Manifest;
  /** Atomic commit of a reviewed manifest; safe to retry with the same manifest. */
  commit(manifest: Manifest): Promise<Receipt>;
  /** Post-crash recovery keyed by the proposal identity. */
  recover(
    ctx: ProposalContext,
  ): Promise<{ receipt: Receipt } | { pending: unknown }>;
}

/** Registration contract for the request-path owner: lanes are looked up by
 * conversation kind; no lane reaches into another lane's module. */
export interface ChatLaneRegistry {
  register(adapter: ChatLaneAdapter<unknown, unknown, unknown, unknown>): void;
  forConversation(
    kind: string,
  ): ChatLaneAdapter<unknown, unknown, unknown, unknown> | undefined;
}

/**
 * Wiring delta the lanes need from the request-path owner (summary worker's
 * lane, per main): a registry instance, per-conversation state load/store
 * (storage rows require the migrations lane's DDL), and the explicit
 * confirmation endpoint that calls buildManifest + commit in one transaction.
 * The lanes above need no shared resolver change beyond that registration.
 */
