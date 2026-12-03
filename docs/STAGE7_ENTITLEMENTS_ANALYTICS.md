# Stage 7 — Entitlements and analytics

Last updated: 2026-12-03
Status: **in progress; tier catalogue and tenant entitlement resolution are implemented, while payment processing and public checkout remain inactive.**

## Implemented foundations

- Migration 0009 creates the plan, subscription, override, and usage-counter schema. Migration 0014 seeds the Essential, Growth, and Elite catalogue and their entitlement values without assigning any business or activating a subscription.
- `forBusiness(db, businessId).entitlements.resolve()` is tenant-bound, default-deny for unknown/missing features, and checks active plan state.
- Per-business overrides can customize an entitled account, but cannot bypass a missing/cancelled subscription or inactive plan. Emergency safety and handoff remain platform-level guarantees.
- Usage counters are tenant-bound and increment atomically from migration 0013's usage-event trigger. Persisted chat messages are now counted only after the request's fenced idempotency completion; the event ID is a keyed hash of the request key, and the insert is conditional on the completion compare-and-set. Replays cannot double-count, and reusing an event ID with different metric/period/amount is rejected. Metric keys and UTC calendar periods are validated on both writes and reads.
- Dashboard analytics API and UI report actual lead counts, daily activity, categories, emergency counts, statuses, and owner-entered won/lost outcomes.
- Analytics requires an inclusive UTC date range no longer than 366 days, shows sample sizes, and explicitly states that no revenue or job value is inferred.
- Automated coverage is in `tests/db.test.mjs` and `tests/dashboard.ui.test.mjs`.

## Safety and commercial guardrails

- Emergency recognition, emergency safety replies, truthful save/send status, and human handoff must remain available on every plan.
- No plan name checks scattered through request handlers; feature decisions must use the tenant-bound resolver.
- Unknown features remain denied. Do not make unknown keys permissive.
- Proposed prices remain display-only and provisional pending measured cost review.
- No payment provider, billing credentials, subscription checkout, automatic plan downgrade, or customer-facing hard usage block is active.
- `recordUsage()` requires a stable opaque event ID and does not increment on replay. The chat path now counts only requests carrying an idempotency key that successfully persist and complete. Requests without a key and failed/unsaved requests are not counted.

## Remaining Stage 7 work

1. Run and record full CI on the current integrated Stage 6 line and this Stage 7–9 branch.
2. Verify a fresh database applies migrations 0009, 0013, and 0014 once, and repeated migration application is a no-op.
3. Add/verify paused/cancelled/inactive-plan and override edge cases, invalid JSON defense, date boundaries, and concurrent increments.
4. Decide how plan assignments and overrides will be provisioned securely; no public self-service plan editing should be added without role checks and audit events.
5. Verify that failed/unsaved chat requests, emergency safety-only fallbacks, and stale claim owners do not increment usage; keep the metric list limited to what is actually instrumented.
6. Verify analytics date boundaries and tenant isolation on the hosted D1 runtime after Stage 6 hosted validation.
7. Update `FEATURE_STATUS.md` and `TEST_CASES.md` only with completed evidence.

## Exit criteria

- Full suite and fresh-database migration tests pass on the integrated branch.
- Entitlement resolver is default-deny, tenant-scoped, and fails safely.
- Usage counters are atomic; actual usage instrumentation is idempotent and period-bound.
- Analytics totals are derived from persisted records and tested for tenant isolation and inclusive UTC date boundaries.
- Emergency detection, safety replies, and human handoff are never gated by plan.
- CI is green and code review is complete.
- Billing and public plan enforcement remain off unless separately approved.

## Founder-approved commercial direction (provisional)

- Essential: $100/month (10,000 USD cents).
- Growth: $150/month (15,000 USD cents).
- Elite: $200/month (20,000 USD cents).
- Prices are proposed launch positioning, not active offers and not yet validated against measured provider costs.
- Do not advertise fixed conversation buckets. Track conversations, provider/model costs, latency, and failures internally. No overage billing or automatic hard cap is enabled.
- A future fair-use policy must be transparent, abuse-resistant, and reviewed against measured costs before launch. No surprise charges.
- The website receptionist, emergency safety guidance, and emergency human handoff are baseline capabilities on every tier. A plan must never disable emergency safety.
- Higher tiers add expanded business capabilities; all tiers use the same core AI engine and safety layer.

The source-of-truth provisional catalogue is `src/billing/plans.js`; its exact product meanings and release gates are in `docs/PLAN_TIERS.md`. Migration `0014_seed_plan_catalogue.sql` seeds reusable plan rows and feature values, but assigns no businesses and creates no subscriptions. The tenant entitlement resolver reads those values only for a tenant with an eligible subscription. No checkout or payment provider is activated.

## Owner Control Center

The separate founder-facing monitoring dashboard is specified in `docs/OWNER_CONTROL_CENTER.md`. It is a planned milestone, not an existing feature. Build it after the telemetry contracts and trustworthy operational data exist; do not display mock values as live metrics.


## Payment status enforcement — implemented on the paid-AI request path

- When the app runs with the live AI provider, the website chat route requires a payment-confirmed `active` business subscription, an active plan, and explicit valid billing-period start/end timestamps with the current time inside that period.
- Missing subscriptions, `trial`, `paused`, `cancelled`, inactive plans, and expired, missing, or invalid billing periods deny website receptionist access. Unknown or failed subscription lookups fail closed.
- The gate runs before idempotency claims, conversation writes, AI provider calls, or lead capture. A non-emergency request receives a generic paused message in the existing widget response shape; no AI conversation is processed or saved.
- Deterministic emergency safety guidance remains available as a safety-only response. It does not run the AI, capture a lead, or claim that the business was notified.
- The development/mock mode remains available for local tests and demonstrations; it is not a paid customer service.
- No payment provider or webhook is connected yet. This code does not accept payment or reactivate accounts itself. A future trusted billing integration must mark a subscription active only after confirmed payment, and pause it promptly after failed/expired payment. No manual or public customer endpoint may self-activate a subscription.


## Tier catalogue completion work

- The Essential, Growth, and Elite definitions are now seeded in migration 0014 at the provisional monthly prices of $100, $150, and $200.
- Capability levels and language arrays resolve as enabled values, while explicit false, null, and empty values remain disabled.
- Business overrides are evaluated only after an eligible subscription and active plan have been confirmed; they cannot revive cancelled or missing subscriptions.
- Migration and tenant-resolution tests cover the seeded price catalogue, no automatic business assignment, per-tier capability values, and tenant isolation.
- The detailed customer-facing comparison, precise capability definitions, nonpayment rules, and remaining release gates are documented in docs/PLAN_TIERS.md.
- The tiers are defined in code, but not ready to sell: follow-up, multiple/conditional routing, Spanish quality review, and higher-tier workflow capabilities still need implementation and end-to-end validation.
