import type { ProposalContext } from "@seasonal-manager/shared-types";

/** Generic optional interpreter slot for the supplier and purchase lanes.
 * Mirrors the customer lane's contract: an interpreter returns an UNTRUSTED
 * candidate only, and the lane's pure reducer still applies every
 * literal-mention, validation, duplicate and revision rule. No provider is
 * registered in the app module by default, so lanes run on their
 * deterministic fallback until a managed transport is wired explicitly. */
export interface LaneInterpretInput<State> {
  text: string;
  context: ProposalContext;
  state: State;
  /** Every resolved name/value string the payload carries (season, supplier,
   * new supplier, products, draft fields). The managed gate refuses any
   * model call unless each string is on the round's synthetic roster, so a
   * draft holding real catalog values can never reach the provider. */
  syntheticEvidence?: readonly string[];
}
export interface LaneInterpreter<State> {
  enabled(context: ProposalContext): boolean;
  /** Set only by a managed transport (trusted server code). Absent means a local/mock interpreter with no external call. */
  readonly channel?: "external_live";
  interpret(input: LaneInterpretInput<State>): Promise<unknown>;
}

export const SUPPLIER_INTERPRETER = Symbol("SUPPLIER_INTERPRETER");
export const PURCHASE_INTERPRETER = Symbol("PURCHASE_INTERPRETER");
export const LANE_SERVICE_TIMEOUT_MS = 9_500;
