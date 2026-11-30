# Stages 7–9 execution plan

Last updated: 2026-11-30
Status: execution plan approved by the founder in chat; engineering only. No billing, paid services, public deployment, live customer data, or production activation is authorized by this approval.

## Guardrails that apply to all three stages

- Keep all work on feature branches. Do not merge to `main` or deploy.
- No real customer data in tests, logs, screenshots, exports, or repository files.
- Preserve strict tenant isolation and minimum-data collection.
- Emergency safety guidance, honest save/send status, and human escalation must never be disabled or placed behind a paid tier.
- Do not weaken password hashing or security controls to make a hosting limit pass.
- Treat automated tests as evidence for only the behavior they exercise; record hosted, provider, human-review, and accessibility checks separately.
- Never mark a stage complete while an exit gate is blocked or unverified.

## Stage 7 — finish product foundations (plans, usage, analytics, intake quality)

### Work already present
- Embeddable website widget and browser/server tests (Stage 7 widget).
- The current integration line already contains Stage 7 foundations: migration 0009 entitlements, a tenant-bound default-deny resolver, per-business overrides, atomic usage counters, date-bounded analytics API, and dashboard analytics view. This branch adds migration 0013, an opaque tenant-scoped usage-event ledger and trigger so retries cannot double-count. The separate `codex/stage-7c-wip` branch contains Spanish/mixed-intent/address/idempotency changes and conflicts with the integrated Stage 6 schema.
- The current integrated line contains migrations 0006–0013, request idempotency with claim fencing, 24-hour reply-ledger retention, structured address fields, and idempotent usage-event receipts.

### Execution order
1. Reconcile the Stage 7C branch before porting code. Use `STAGE7C_RECONCILIATION.md` as the conflict inventory; do not merge it wholesale.
2. Preserve the Stage 6 idempotency contract (`Idempotency-Key`, `chat_request_dedup`, claim tokens, cascade, purge). Do not introduce the competing `message_receipts` / `clientMessageId` ledger.
3. Preserve Stage 6 structured address columns (`address_line1`, `address_line2`, `city`, `state`). Do not add a second `address` / `unit` representation.
4. Port only non-conflicting Stage 7C improvements: Spanish phrase catalog/parity checks, mixed-intent splitting, language preference in emergency detection, and widget language switching. Merge the two address prompt catalogs without asking for unnecessary personal information.
5. Complete the existing entitlement/usage/analytics implementation: verify resolver edge cases, migration 0013's idempotent event trigger, UTC date validation, dashboard metric accuracy, and tenant isolation. Usage-event receipts are now keyed by a stable opaque event ID; do not create a second entitlement migration or duplicate tables.
6. Add atomic usage-accounting tests, reset-boundary/time-zone tests, override isolation tests, cross-tenant analytics tests, and tests proving safety features remain available at every plan level.
7. Verify the new persisted-chat usage instrumentation: stable event ID derived from the existing idempotency key, inserted only when the fenced completion succeeds, with failed/unsaved/stale-owner requests excluded. Keep hard usage blocking inactive until the behavior is transparent and tested.
8. Keep prices and limits provisional. No billing provider, payment collection, or plan enforcement that could interrupt emergency handling.

### Exit criteria
- Reconciled migrations with no duplicate numbering, schema semantics, or idempotency mechanisms.
- Full suite and fresh-database migration tests pass on the integrated branch.
- Entitlement resolver is default-deny, tenant-scoped, and fails safely.
- Usage counters are atomic, idempotent, and date-bound.
- Analytics totals are derived from persisted events and tested for tenant isolation and boundary dates.
- Emergency detection, safety replies, and human handoff are not gated by plan.
- CI is green; code review and feature-status docs updated.

## Stage 8 — security, resilience, backup/recovery, operations

### Workstreams
1. **Authorization/privacy:** extend the independent Stage 6 review with a cross-tenant IDOR matrix for leads, conversations, notifications, invitations, members, contacts, settings, audit events, privacy exports, and retention actions. Test read, write, delete, export, search, and side effects.
2. **Viewer minimization:** test phone/email/address redaction across international formats, multiline and encoded text, search, CSV, API responses, and event details. Do not rely only on masking in the UI.
3. **Concurrency:** test last-owner protection, invitation acceptance/revocation races, role revocation, idempotency takeover, and notification lease recovery.
4. **Abuse controls:** validate per-client/per-business limits, registration/login throttles, emergency rejection counters, notification budgets, and safe behavior when the limiter store is unavailable. Do not suppress emergency safety text.
5. **Audit minimization:** verify audit records contain actor/action/target/time and minimal non-customer detail; never include passwords, tokens, message text, full contact details, or addresses.
6. **Backup and recovery:** run a local isolated backup/restore drill first; document Cloudflare D1 Time Travel and export recovery separately. A hosted restore test requires the founder's authenticated Cloudflare account and a disposable database.
7. **Operational runbooks:** incident triage, database outage, notification backlog, suspected cross-tenant access, secret rotation, retention/deletion, backup restore, and rollback.
8. **Readiness report:** list each control, evidence, environment, date, pass/fail/blocker, residual risk, and owner action.

### Exit criteria
- Full automated suite passes, including negative cross-tenant tests and concurrency regressions.
- Fresh database migration and backup/restore drills pass in an isolated environment.
- Hosted D1 backup/restore remains explicitly blocked until a real isolated hosted test is completed; local success is not a substitute.
- Runbooks are actionable and tested with a tabletop exercise.
- Independent security review findings are either fixed and regression-tested or documented as accepted blockers.
- No secrets or customer data are present in the repository or CI artifacts.

## Stage 9 — controlled launch preparation (not a launch)

### Workstreams
1. Real-provider readiness review: compare provider cost, privacy terms, data processing, retention, security, idempotency, webhooks, failure behavior, and verified-sender requirements. Do not send live messages until the founder approves provider, sender, and test recipients.
2. Real-model readiness: select a model only after privacy and cost review; keep redaction, verified-knowledge boundaries, response guard, and deterministic emergency handling outside model authority. Run a documented evaluation before enabling customer-facing inference.
3. Customer-facing readiness: plumbing-business knowledge setup, site-key/origin setup, widget installation, owner onboarding, human handoff, and support/escalation instructions.
4. Human review: licensed plumbing professional review of emergency instructions; native Spanish review; manual screen-reader and real-device checks.
5. Commercial readiness: measured per-business costs, usage limits, support burden, pricing, terms/privacy notice, retention/deletion, and incident contacts. Prices remain provisional until measured.
6. Pilot design: one consenting test business, synthetic/test inquiries first, written scope, success metrics, rollback plan, support hours, and explicit stop conditions. No production data or public pilot until separately approved.
7. Final go/no-go: evidence-based checklist. A no-go is the correct outcome if any high-severity safety, privacy, tenant-isolation, notification, or recovery gate remains open.

### Exit criteria
- All required external reviews and hosted tests have evidence, not assumptions.
- Real AI and notification providers have passed isolated tests with approved credentials and recipients.
- Customer-facing policies and operational procedures have been reviewed.
- Pilot scope, metrics, rollback, and stop conditions are written and approved.
- Founder signs a separate explicit launch authorization. Completing Stage 9 does not itself authorize deployment, billing, public access, or customer onboarding.

## Current known blockers
- Stage 6 hosted Worker/D1 validation: needs founder Cloudflare login and isolated free test resources.
- Real email delivery: needs provider account, verified sender domain, approved test recipient, and explicit send approval.
- Live AI evaluation: needs provider choice, key, cost/privacy approval, and test prompts.
- Native Spanish and professional emergency review: requires qualified human reviewers.
- Manual screen-reader and physical-device checks: require human testing.
- Stage 7C reconciliation: the branch has migration-number and semantic conflicts; no wholesale merge is safe.
