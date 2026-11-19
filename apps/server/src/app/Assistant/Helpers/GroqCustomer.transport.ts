import { DEFAULT_MODEL, QA_MAX_WINDOW_MS } from "./GroqAssistant.engine";
import { GroqProposalTransport, ProposalFetch } from "./GroqProposal.transport";
import { ProposalDiagnosticError } from "./Assistant.proposal-diagnostics";
import type { ProposalContext } from "./Assistant.order-proposal";
import { TokenLedger } from "./Assistant.ledger";
import {
  CustomerInterpretConfig, CustomerInterpretInput, CustomerInterpreter,
  StructuredCustomerInterpreter, parseCustomerInterpretation,
} from "./Assistant.customer-interpreter";
import type { CustomerProposalFixture } from "../Service/CustomerProposal.fixture";

/** Managed gate for the customer interpreter. Default off. Own env names, own owner, own fixture and its
 * own cumulative call cap/anchor: nothing here reads or resets the order interpreter's ASSISTANT_INTERPRET_* values.
 * The activation anchor and window are supplied per approved round through the environment, never hardcoded here.
 */
export const CUSTOMER_INTERPRET_OWNER = 11;
/** Hard ceiling for one anchor. The environment can only lower it. */
export const CUSTOMER_CALL_CEILING = 6;
export function readCustomerInterpretConfig(env: NodeJS.ProcessEnv = process.env): CustomerInterpretConfig {
  const num = (v: string | undefined) => (v && /^\d+$/u.test(v) ? Number(v) : NaN);
  const max = num(env["ASSISTANT_CUSTOMER_INTERPRET_MAX_CALLS"]);
  const since = num(env["ASSISTANT_CUSTOMER_INTERPRET_SINCE"]);
  const budgetSince = num(env["ASSISTANT_CUSTOMER_INTERPRET_BUDGET_SINCE"]);
  const on =
    env["SITE_NAME"] === "seasonal-manager-dev" &&
    env["ASSISTANT_CUSTOMER_ENV"] === "seasonal-manager-dev" &&
    env["ASSISTANT_CUSTOMER_ENABLED"] === "1" &&
    env["ASSISTANT_CUSTOMER_INTERPRET_ENABLED"] === "1" &&
    env["ASSISTANT_CUSTOMER_INTERPRET_FREE_VERIFIED"] === "1" &&
    env["ASSISTANT_CUSTOMER_INTERPRET_ZDR_VERIFIED"] === "1" &&
    // Exclusive: no other assistant path, order interpreter or save gate may be on at the same time.
    env["ASSISTANT_ENGINE_ENABLED"] !== "1" && env["ASSISTANT_PROPOSAL_ENABLED"] !== "1" &&
    env["ASSISTANT_SAVE_ENABLED"] !== "1" && env["ASSISTANT_CUSTOMER_SAVE_ENABLED"] !== "1" && env["ASSISTANT_CUSTOMER_SAVE_LOCAL"] !== "1" && env["ASSISTANT_INTERPRET_ENABLED"] !== "1" &&
    !!env["ASSISTANT_CUSTOMER_FIXTURE"] &&
    env["ASSISTANT_CUSTOMER_INTERPRET_FIXTURE"] === env["ASSISTANT_CUSTOMER_FIXTURE"] &&
    Number.isSafeInteger(max) && max > 0 && max <= CUSTOMER_CALL_CEILING &&
    Number.isSafeInteger(budgetSince) && budgetSince <= since &&
    !!env["GROQ_API_KEY"];
  return {
    enabled: on, owner: num(env["ASSISTANT_CUSTOMER_INTERPRET_OWNER"]), since,
    until: num(env["ASSISTANT_CUSTOMER_INTERPRET_UNTIL"]),
    budgetSince, maxCalls: on ? max : 0, model: DEFAULT_MODEL,
  };
}
export function customerInterpretWindow(owner: number, env: NodeJS.ProcessEnv = process.env, now = Date.now()) {
  const c = readCustomerInterpretConfig(env);
  return c.enabled && owner === CUSTOMER_INTERPRET_OWNER && c.owner === owner &&
    Number.isSafeInteger(c.since) && Number.isSafeInteger(c.until) && c.until > c.since &&
    c.until - c.since <= QA_MAX_WINDOW_MS && now >= c.since && now < c.until;
}
export function managedCustomerInterpreter(
  ledger: TokenLedger,
  fixtures: Pick<CustomerProposalFixture, "find" | "assertExclusive">,
  env: () => NodeJS.ProcessEnv = () => process.env,
  doFetch?: ProposalFetch,
): CustomerInterpreter {
  const allowed = () => customerInterpretWindow(CUSTOMER_INTERPRET_OWNER, env());
  const transport = new GroqProposalTransport(() => env()["GROQ_API_KEY"] ?? "", doFetch, allowed, parseCustomerInterpretation);
  const core = new StructuredCustomerInterpreter(ledger, transport, () => readCustomerInterpretConfig(env()),
    (ctx: ProposalContext) => ctx.ownerId === CUSTOMER_INTERPRET_OWNER && allowed());
  return {
    channel: "external_live",
    enabled: (ctx) => core.enabled(ctx),
    async interpret(input: CustomerInterpretInput) {
      if (!core.enabled(input.context)) throw new ProposalDiagnosticError("interpretation_disabled");
      let fixture: Awaited<ReturnType<typeof fixtures.find>>;
      try {
        fixture = await fixtures.find(undefined, env()["ASSISTANT_CUSTOMER_INTERPRET_FIXTURE"]);
      } catch {
        throw new ProposalDiagnosticError("fixture_unavailable");
      }
      if (fixture.owner !== CUSTOMER_INTERPRET_OWNER || !fixture.enabled ||
          fixture.id !== env()["ASSISTANT_CUSTOMER_INTERPRET_FIXTURE"])
        throw new ProposalDiagnosticError("interpretation_fixture_mismatch");
      await fixtures.assertExclusive(fixture);
      return core.interpret(input);
    },
  };
}
