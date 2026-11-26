# Password recovery: review and reproduction guide

Scope of this change: email-link password recovery (forgot/reset) across `apps/security` (token
mint/redemption, background delivery, circuit breaker), `apps/server` (proxy, two-hop identity,
legacy HMAC fence) and `apps/client` (forgot/reset screens). Everything runs locally; no account,
no live email, no deploy is required to verify any of it.

> **v6.1 doc-only correction (code unchanged from v6).** SAFETY NOTE: by default this code sends
> mail WITHOUT any cron. `forgot-password` runs an inline bounded drain (`RESET_INLINE_WINDOW_MS`,
> default 6000 ms; a value below 3000 turns it off; skipped when more than 60 recovery requests
> arrived in the current minute, counted for every request). So withholding the scheduler alone never
> establishes "no mail is sent". To guarantee no send, leave the mail provider/credentials unset or
> set `RESET_INLINE_WINDOW_MS=0` AND do not wire the scheduled drain. The scheduled drain
> (`/api/internal/drain-resets`) is only the retry path for provider errors, backoff, an open
> circuit and the inline cap. Statements below that say requests "queue but no email is sent
> until scheduling is wired" described v5 and are corrected in this version.

## Environment

- Node: the repo's pinned major (developed and verified on Node 22). `npm ci` from the repo root.
- PostgreSQL for integration tests: no server install needed. `node tools/dev-db.mjs` downloads
  and launches an embedded Postgres on localhost:5432 with credentials
  `postgres://seasonal:seasonal_dev_only@localhost:5432/seasonal`. Keep it running in the
  background while testing; kill it afterwards. (Linux x86_64; on other platforms point
  `DATABASE_URL` at any scratch Postgres 15+ instead.)
- Env for tests: `DATABASE_URL=postgres://seasonal:seasonal_dev_only@localhost:5432/seasonal`.
  Each integration spec creates and drops its own random schema, so no seeding or cleanup is
  needed. Mail is always a stub in tests; no API keys are required.

## Verify

```
npm ci
node tools/dev-db.mjs &                      # or any scratch Postgres via DATABASE_URL
export DATABASE_URL=postgres://seasonal:seasonal_dev_only@localhost:5432/seasonal
npx nx run security:test                     # token/mailer/lock/fence/breaker/outbox suites (46 tests)
npx nx run server:test --testPathPatterns='auth-remote|security-fetch-retry|profile|auth-helpers'
npx nx run client:test                       # recovery screens incl. reset under an active session
npx nx run-many -t build -p client,server,security
```

Test baseline (corrected). On pure dev/pre-dev the four Assistant-area specs (`assistant-actions-http`,
`assistant-source-ownership`, `assistant-entry-boundaries`, `AssistantAction.bridge`) DO NOT EXIST; they arrive
only with the AI overlay, so an earlier statement that they "fail to compile here" was stale and is withdrawn.
In the combined tree they compile and pass. The one baseline failure on pure dev is
`purchase-commit.int.spec` (3 tests). Cause, shown by swapping only that spec file onto pure code: its fixture
lookups are not scoped by userId, so with multi-user seed data they pick another user's rows (EntityNotFoundError);
the overlay's version scopes them and passes against UNCHANGED pure Purchase code. The 3 tests were not fixed
by product code, and the test file change is the whole difference.

## Token and message timing (reviewer-verified, local clock tests)

- A reset link expires 30 minutes after the token is GENERATED (minted), not after the request, the send, or
  receipt. Provider delay shortens the time left in the inbox.
- Each link is single use; repeat redemption is rejected.
- After a failed or uncertain send, the earlier token stays live during backoff until the retry retires it and
  mints a replacement. Never state that a link expired "from send" or "from receipt".
- If the user requests resets several times, only the most recent message's link should be used.
- The email wording now says the link is valid 30 minutes from creation, single use, and to use the latest message after
  repeated requests. The user approved this exact text on 2026-11-26; `reset-email-wording.spec.ts` asserts it.

## No-send controls (every path that can send)

Provider selection is Gmail (GMAIL_CLIENT_ID + GMAIL_CLIENT_SECRET + GMAIL_REFRESH_TOKEN + MAIL_FROM), else Brevo
(MAIL_API_KEY + MAIL_FROM), else none. Mail can only leave if a provider exists AND APP_BASE_URL is set.
- Unsetting MAIL_FROM disables both providers. Unsetting APP_BASE_URL also makes the request endpoint answer 503.
- Brevo fallback needs only MAIL_API_KEY + MAIL_FROM: clearing the Gmail variables alone does NOT stop sending.
- With no provider, forgot-password answers 503 and queues nothing, and the drain returns sent 0 (source reading,
  not a hosted run).
- Callable drains: the inline window (RESET_INLINE_WINDOW_MS, default 6000, below 3000 = off) runs inside each
  forgot-password request; `POST /internal/drain-resets` runs a drain for anyone holding INTERNAL_KEY (the app
  server holds it). A scheduler is not required for sending. Rows queued while a provider existed stay deliverable
  until their 30-minute request TTL, so check the outbox is empty before adding credentials.
- Covered by `mailer-nosend-matrix.spec.ts` (5 tests).

## Delivery lifecycle (durable outbox)

The anonymous forgot-password endpoint only VALIDATES and ENQUEUES a durable request row
(`password_reset_request`) and answers 204: no account lookup, no token minting, no provider
contact on the request path. Admission is membership-independent and bounded: a single atomic
insert, serialized on a dedicated advisory lock, runs only while an OFFSET 999 existence probe
finds fewer than 1000 queued rows and a bounded per-email probe finds fewer than 3, so
anonymous PII stays finite; every request carries a 30-minute TTL and expired rows are purged
(with their currently-linked token retired), never delivered late.

Account lookup, cooldown, token minting and the actual send all happen in
`SecurityService.drainResetDeliveries`, exposed as the internal-key endpoint
`POST /api/internal/drain-resets`. The invocation has an AGGREGATE deadline (20s default): no
new item starts without 2s of budget left, and every DB phase (claim, phase-1, pre-send,
failure, acceptance, bookkeeping, purges) runs in a transaction where EVERY statement is
preceded by a wrapper that recomputes the remaining budget and re-arms statement_timeout and
lock_timeout to it (SET LOCAL). This matters because PostgreSQL restarts statement_timeout per
statement (verified live: under one 400ms arming, two 300ms sleeps both pass; re-armed to
200ms, a 500ms sleep aborts at ~200ms with 57014) - arming once at BEGIN cannot enforce a
deadline across multi-statement work. Pool acquisition is bounded by the static
connectionTimeoutMillis (5s), and the first wrapper call after acquisition re-reads the clock,
so an acquisition that consumed the budget aborts the phase before any work statement. When
the budget runs out, the phase throws/rolls back and reports expiry: the row stays claimed and
is reclaimed after the claim timeout. COMMIT is a single fast statement under the last arming;
the provider wait itself is capped by the remaining budget. This is an OPERATIONAL bound with
finite, documented overruns - not a guaranteed wall-clock finish: acquisition can add up to the
static 5s pool timeout before the phase aborts, COMMIT runs under the last arming, and the
provider can keep its own socket after our wait aborts. The deployment gate is therefore: the
host function limit must provably exceed the drain budget plus this headroom (e.g. Netlify
function timeout vs the 20s budget + 5s acquisition + commit) - verified with deploy evidence
at integration time, before the scheduler is wired. Until that is verified there is NO claim
that the drain fits any specific platform limit. The security service deploys as a serverless
function per `apps/security/netlify.toml` and `vercel.json`, so NO in-process/background
continuation is used anywhere).

Crash/ownership model (deterministic, no absolute-reliability claims):
- ONE lock order everywhere: user -> sessions -> tokens -> queue. change/reset, the drain,
  failure handling and the purges all follow it, so concurrent paths cannot deadlock; the
  drain's phase-1 transaction additionally retries on an unexpected deadlock (40P01, x3).
- Hard DB bounds: pool max 10, connect 5s, statement_timeout 10s, lock_timeout 5s,
  idle_in_transaction 15s as session defaults - AND inside every drain phase the per-statement
  wrapper re-arms statement/lock timeouts to the remaining invocation budget before each
  query, so each statement and lock wait is individually capped by the time actually left.
  A stuck statement/lock/transaction is aborted by Postgres inside the window and the fencing
  below recovers; the provider timeout alone is never
  relied on for the invocation budget.
- A claim stamps `claimedAt` AND a random `claimId`; every later row transition is fenced on
  that claimId, so a stale worker whose claim was reclaimed (120s timeout) moves nothing.
- Ownership is proven by a guarded transition AFTER the account lock is taken: a password
  change or reset that committed while the worker waited for the lock deleted the queue row,
  the guarded UPDATE moves 0 rows, the transaction rolls back, and nothing is minted or sent.
- change/reset lock the account row FOR UPDATE before validating, and resetPassword re-reads
  the token row FOR UPDATE after the account lock: a token retired while the reset waited is
  rejected on the fresh read, never honored from the stale one.
- Each attempt mints a token linked to its request (`requestId`/`activeTokenId`) and records an
  explicit provider outcome: `prepared` (no answer yet), `accepted` (provider took the email),
  `uncertain` (failure/timeout - a timeout is NEVER equated with "not sent").
- A reclaim of `prepared`/`uncertain` retires the exact linked token (idempotently, before any
  queue-row lock) and mints+sends a fresh one in the same transaction, so at most one live
  token exists per request; a reclaim of `accepted` only finishes bookkeeping (sentAt + row
  removal) - no re-send, no invalidation of the delivered token. Cooldown and budget-drop paths
  retire the linked token on the same policy: no consume path leaves an untracked live token.
- Provider acceptance is persisted as its own fenced write, separate from bookkeeping, so a
  post-acceptance crash is recoverable without guessing; bookkeeping failure leaves a durably
  `accepted` row that the next drain completes.
- Eligibility, cooldown, retirement and minting run in one short transaction holding the user
  row lock (`FOR UPDATE`); the provider wait is always outside any transaction. Password
  change/reset also DELETE the account's queued requests inside their existing lock - a request
  queued before a credential change is cancelled by it, and an in-flight drain on it loses its
  guarded transition.
- A failed attempt releases the claim with a backoff (`nextAttemptAt`: +60s, then +300s), so a
  single drain window never retries a row and 3 attempts cannot burn in one pass; the attempt
  budget (3) then drops the request together with its last linked token. An open circuit
  breaker pauses delivery before any claim and leaves every row queued - but retention purges
  run BEFORE the breaker check, so a prolonged outage cannot stop TTL/audit cleanup.
- Retention: spent/expired token rows are kept 7 days for the delivery audit, then purged in
  bounded batches (100/pass). Expired request rows go through a durable TOMBSTONE protocol
  (batches of 50/step), every step idempotent and in its own single-table transaction, so any
  crash or phase-expiry is finished by the next drain: (A0) rows with DURABLE provider
  acceptance ('accepted') are never tombstoned - their emailed token must stay live - instead
  sentAt is stamped and the row is consumed atomically (tokens before queue), guarded on the
  current 'accepted' state; (A) remaining expired rows are marked sendState='purged' by an
  UPDATE whose expiry/state predicates sit on the OUTER WHERE as well as the subquery, so
  Postgres re-evaluates them against the post-lock-wait row version (EvalPlanQual) - a row
  that became 'accepted' while the statement waited is skipped, never overwritten from the
  stale snapshot - and the mark commits each row's CURRENT linkage with it; (B) every live
  token still linked from ANY tombstoned row - including one left by
  a pass that crashed between A and B - is retired; (C) tombstoned rows whose token is dead (or
  gone) are deleted. No crash can strand a live token without its request row, no transaction
  holds locks on both tables, and tombstoned rows are inert to workers (every claim/transition
  fence requires expiresAt > now). Residual, by design: a token minted shortly before its
  request expired stays redeemable until its own expiresAt (same 30-minute scale); request TTL
  is not a token-revocation channel. If the scheduler
  never runs, only the inline drain delivers (default on; rows that miss it, e.g. after a provider
  error, wait for the next recovery request or expire) and the caps (at most 1000 rows / 3 per email) are the
  explicit PII bound. An outage longer than the 30-minute TTL means those requests expire
  unsent - recovery email is best-effort, not assured; the user simply requests again.
- Claim selection uses the `nextAttemptAt` index with `FOR UPDATE SKIP LOCKED` (due order, fair
  across workers); admission is serialized on a dedicated advisory lock, so the global/per-email
  cap checks cannot race.

HONEST DELIVERY SEMANTICS (no invented exactly-once): emails are AT-LEAST-ONCE per request. A
worker paused inside the provider call can still deliver after losing ownership (cancellation,
reclaim, or the acceptance write failing after the provider said yes); the pre-send guarded
check narrows this window but cannot close it - that is a distributed-systems fact, not a bug
to claim away. What IS guaranteed: any superseded attempt's token is retired before its
replacement exists, so at most one emailed link per request is ever redeemable, the late/older
link is dead, and after 3 uncertain rounds the request is dropped with its last token retired
(so delivery is best-effort, not assured, under a sustained provider outage).

INTEGRATION GATE (not wired in this diff, per the freeze on deploy config): delivery requires a
scheduled invocation of `/api/internal/drain-resets` with the internal key. Research lead: a
Netlify scheduled function on the security site (scheduled functions are documented as
available on all plans with standard cron expressions - but current plan usage/quotas must be
verified before relying on it as zero-added-cost). Note `INTERNAL_KEY` also gates
`/api/internal/introspect` and `/api/internal/exchange`, so it must NEVER be handed to an
external pinger service: its blast radius is all internal endpoints, not just the drain. The
production topology (whether the security service stays its own Netlify site or moves with the
frontend host) is unverified and must be confirmed at integration. Until scheduling is wired at
deploy, delivery relies on the inline drain in forgot-password (default on, see the safety note at
the top), so mail CAN be sent without a scheduler; only retries after a failure are missing.
Scheduler sizing is provisional: free-plan figures (Netlify scheduled functions run on published
deploys only, 30 s limit; Neon Free 100 CU-hours/project with scale-to-zero after 5 minutes, so a
1 to 5 minute cron is ruled out and a 15 minute cron is estimated at about 63 CU-hours at the minimum
0.25 CU size) are estimates; hosted timings and autoscaled compute are unmeasured. Token validity (30 minutes) comfortably
covers a 1-minute drain cadence. `TRUSTED_CLIENT_IP_HEADER` is likewise a deployment-evidence
gate: the default (unset) trusts no client-sent header and buckets by socket address - safe,
though co-located clients may share a quota behind one egress IP.

## Deployment notes (no action taken - integration is held)

Required env at deploy time: `INTERNAL_KEY` (app<->security shared secret),
`APP_BASE_URL` (https origin only; credentials/query/fragment/sub-path are rejected),
`MAIL_API_KEY` + `MAIL_FROM` once a sender route is chosen (provider decision still open),
and `TRUSTED_CLIENT_IP_HEADER` naming the single header the hosting edge sets and strips
(on Netlify: `x-nf-client-connection-ip`; unset means "trust no client-sent header", the safe
default for any other host). The `app_user.passwordChangedAt` migration runs with the rest.

## No-send plan, empirically verified (reviewer, local)

- Provider absent (any APP_BASE_URL): forgot-password answers 503 and queues nothing; drain-resets returns 200 with sent 0.
- Provider present but APP_BASE_URL unset or invalid (must be an https origin, no path): same, 503, nothing queued.
- Provider present and APP_BASE_URL valid: requests queue (cap 1000 rows, 3 per email) and the inline window sends from the request path. With RESET_INLINE_WINDOW_MS=0 and no scheduler they still send if anyone calls POST /internal/drain-resets with INTERNAL_KEY. An empty outbox is therefore NOT a durable no-send control.
- Durable controls: leave BOTH provider sets unset (Gmail trio + MAIL_FROM, MAIL_API_KEY + MAIL_FROM) or leave APP_BASE_URL unset.
- The mailer is built at module init, so env changes count only for fresh instances. A warm worker keeps its old mailer. Removing env is not an instant rollback; redeploy or wait for cold start, and treat a warm instance as still able to send.

## Maintenance and risk notes

- The assistant token ledger has no retention or cleanup: rows accumulate indefinitely (reviewer finding). Free-tier storage is 1 GB per Neon project; not urgent at dev volumes, revisit if usage grows. No cleanup redesign proposed.
- Diagnostic and later campaign migrations (1764100004000 onward) live only under tests/historical-migrations and are reference-only; the server MIGRATIONS list ends at 1764100003000. The diagnostic path needs ASSISTANT_SINGLE_DIAGNOSTIC_ENABLED=1 and ASSISTANT_FINAL18_QA_ENABLED=1 and SITE_NAME=seasonal-manager-dev together; with flags unset it is off. Do not register the historical campaigns, and do not set those flags.
