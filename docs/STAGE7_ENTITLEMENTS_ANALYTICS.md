# Stage 7 — Entitlements and analytics

Last updated: 2026-11-30
Status: **in progress; billing and hard plan enforcement are inactive.**

## Implemented foundations

- Migration 0009 creates plans, plan entitlement values, business subscription assignments, per-business overrides, and period-based usage counters.
- `forBusiness(db, businessId).entitlements.resolve()` is tenant-bound, default-deny for unknown/missing features, and checks active plan state.
- Per-business overrides are supported and take precedence over plan values.
- Usage counters are tenant-bound and increment atomically from migration 0013's usage-event trigger. Stable tenant-scoped event IDs make retries idempotent; reusing an event ID with different metric/period/amount is rejected. Metric keys and UTC calendar periods are validated on both writes and reads.
- Dashboard analytics API and UI report actual lead counts, daily activity, categories, emergency counts, statuses, and owner-entered won/lost outcomes.
- Analytics requires an inclusive UTC date range no longer than 366 days, shows sample sizes, and explicitly states that no revenue or job value is inferred.
- Automated coverage is in `tests/db.test.mjs` and `tests/dashboard.ui.test.mjs`.

## Safety and commercial guardrails

- Emergency recognition, emergency safety replies, truthful save/send status, and human handoff must remain available on every plan.
- No plan name checks scattered through request handlers; feature decisions must use the tenant-bound resolver.
- Unknown features remain denied. Do not make unknown keys permissive.
- Proposed prices remain display-only and provisional pending measured cost review.
- No payment provider, billing credentials, subscription checkout, automatic plan downgrade, or customer-facing hard usage block is active.
- `recordUsage()` now requires a stable opaque event ID and does not increment on replay. Do not instrument retryable chat paths until their caller can supply the same stable event ID for every retry.

## Remaining Stage 7 work

1. Run and record full CI on the current integrated Stage 6 line and this Stage 7–9 branch.
2. Verify a fresh database applies migrations 0009 and 0013 once, and repeated migration application is a no-op.
3. Add/verify paused/cancelled/inactive-plan and override edge cases, invalid JSON defense, date boundaries, and concurrent increments.
4. Decide how plan assignments and overrides will be provisioned securely; no public self-service plan editing should be added without role checks and audit events.
5. Wire usage recording only at a point where the stable event ID is derived from the existing chat idempotency key; ensure failed/unsaved requests do not count.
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
