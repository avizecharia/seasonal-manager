# Assistant QA expiry

This change is a guard only. It does not turn the assistant on or authorize a live test.
The engine remains off by default. Do not put a live key or activation values in committed files.

An approved QA activation must supply both `ASSISTANT_QA_SINCE` and
`ASSISTANT_QA_UNTIL` as positive, safe integer Unix timestamps in milliseconds.
The end must be later than the start and no more than 1,200,000 ms (20 minutes)
after it. Missing, malformed, unsafe or inconsistent values fail closed.
A future start stays disabled until that start. At the exact end time, new
provider calls are blocked. A shorter window is allowed.

Status and reply use the same time-window guard. A reply also checks again after
waiting for its token-ledger reservation and immediately before the provider
send, including when preparing a prompt took time. A configuration change while
waiting also blocks that request. Its reservation stays counted conservatively.
Existing user, conversation, season, six-attempt and token limits remain in place.

Expiry does not retract work already sent. An in-flight request can finish after
the deadline. The existing request timeout is not proof that provider-side work
has stopped. Deployment-based manual shutdown is still separate from this guard.

Tests use a fake clock, fake ledger and mocked provider. They cover both time
boundaries, invalid configuration, expiry/config changes during quota waiting,
failure-accounting errors, identity/conversation isolation and an in-flight result.
No live activation or provider request is needed to test the guard.
