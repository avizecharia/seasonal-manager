/* Non-content diagnostics only. Never include provider text, prompts, identifiers or credentials. */
const CODES = [
  "interpretation_disabled",
  "invalid_message",
  "invalid_proposal_catalog",
  "prompt_limit",
  "interpretation_rate_limited",
  "interpretation_timeout",
  "service_timeout",
  "transport_disabled",
  "missing_key",
  "transport_aborted",
  "transport_failed",
  "provider_rate_limited",
  "provider_usage_overshoot",
  "provider_auth_failed",
  "provider_failed",
  "response_read_failed",
  "response_too_large",
  "invalid_response",
  "response_incomplete",
  "response_tool_calls",
  "invalid_candidate_json",
  "invalid_candidate",
  "invalid_interpretation",
  "interpretation_fixture_mismatch",
  "interpretation_not_synthetic",
  "fixture_unavailable",
] as const;
export type ProposalFailureCode = (typeof CODES)[number];
export class ProposalDiagnosticError extends Error {
  readonly code: ProposalFailureCode;
  readonly httpStatus?: number;
  /** Derived, content-free facts attached on the way up; re-validated again at the log boundary. */
  shape?: unknown;
  usage?: unknown;
  constructor(code: ProposalFailureCode, httpStatus?: number) {
    const safeCode = (CODES as readonly string[]).includes(code)
      ? code
      : "invalid_interpretation";
    super(safeCode);
    this.code = safeCode;
    if (
      Number.isInteger(httpStatus) &&
      httpStatus! >= 100 &&
      httpStatus! <= 599
    )
      this.httpStatus = httpStatus;
  }
}
export function proposalFailureDiagnostic(error: unknown): {
  event: "proposal_interpretation_failed";
  code: ProposalFailureCode | "unexpected";
  httpStatus?: number;
} {
  // Ordinary exceptions and objects are not trusted diagnostic sources. Never stringify them.
  if (!(error instanceof ProposalDiagnosticError))
    return { event: "proposal_interpretation_failed", code: "unexpected" };
  const code = (CODES as readonly string[]).includes(error.code)
    ? error.code
    : "unexpected";
  return {
    event: "proposal_interpretation_failed",
    code,
    ...(Number.isInteger(error.httpStatus) &&
    error.httpStatus! >= 100 &&
    error.httpStatus! <= 599
      ? { httpStatus: error.httpStatus }
      : {}),
  };
}
