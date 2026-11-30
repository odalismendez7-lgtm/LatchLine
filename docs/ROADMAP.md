# Roadmap and Future Improvements

Last updated: 2026-11-30 · Each stage ends with: what was built, files changed, tests run, errors/limitations, next step. Nothing deploys publicly or costs money without founder approval.

## Stages

| Stage | Scope | Exit criteria |
|---|---|---|
| 1 (done) | Docs foundation, test harness, baseline tests | Docs written, baseline tests run and recorded |
| 2 (done, 2026-11-17) | Research: hosting limits, AI provider pricing and privacy. Provider interface + mock + router, industry pack, knowledge schema and retrieval, safety layer v1, Worker wired to safety and retrieval | Research recorded; 181 tests: 177 pass, 0 fail, 4 TODO. Leftovers carried forward: professional review of safety procedures (KI-12), re-verify prices (KI-13), real-runtime measurements (KI-14) |
| 3 (done, 2026-11-17) | Data layer with tenant isolation, conversation engine, KB loading, response guard, lead capture with dedupe, rate limiting, emergency gaps closed, UI connected | 468 tests pass, 0 TODO. Carried forward: real D1 verification (KI-15), notifications/dashboard (KI-18), retention policy (KI-17), professional review (KI-12) |
| 4 | Notifications outbox (mock), handoff, degraded mode, failure tests | Failed-notification and AI-outage tests passing |
| 5 (done, 2026-11-19) | Auth, roles, owner dashboard (mobile + desktop), contact verification (simulated) | 705 tests pass, including cross-business and UI tests. Carried forward: KI-30 to KI-39 |
| 6 (done as far as possible, 2026-11-19) | Runtime and database integration: real-process and Worker-entry integration tests, persistence, failure handling, local setup. **Update 2026-11-21: the runtime validation ran on real local workerd and local D1 (790 tests pass, `RUNTIME_VALIDATION.md`). Still open: hashing on the hosted service, CPU/memory limits, hosted D1 (KI-30, KI-40, KI-15)** | 790 tests pass |
| 6c (built, tests pass, 2026-11-22) | Conversation intelligence around the mock AI: in-conversation memory, no repeated questions or answers, frustration/confusion/handoff reading, stuck-conversation recovery, minimal progressive lead collection, honest answers about status/dispatch/booking, tighter guard and knowledge pressure handling, repeated-emergency handling. Deterministic code only (`src/engine/signals.js`, `phrases.js`, `engine.js`). **Added between 6 and 7 at the founder's request; it does not replace Stage 7/8. Real-model behavior is NOT verified (no provider approved)** | 926 tests pass (136 new); see `TEST_CASES.md` and KI-46 to KI-49 |
| 6d (built, tests pass, 2026-11-22) | Emergency partial-lead persistence (KI-23/KI-47): an emergency conversation now saves a lead and queues one alert as soon as the customer's own emergency message exists, even with no phone or email. Incomplete leads are marked in the database view, dashboard (chip, filter, count) and alert email. One follow-up alert when contact arrives, partial leads update safely later (`leads.update`), no duplicates on retries. Migration 0005 (notification `variant`). **Mock notifier only: no real delivery verified. Not production-ready** | 991 tests pass (65 new in `tests/emergency.partial.test.mjs`); see `TEST_CASES.md`, KI-23/KI-47 and KI-50 to KI-53 |
| 6d-audit (done, 2026-11-23) | Independent security/reliability audit of Stage 6d: 10 confirmed bugs fixed with regression tests (lost follow-up alerts, silent contact overwrite, viewer search/redaction leaks, update race, split-emoji failure); two independent review passes. Unresolved: alert flooding (KI-55), hosted D1 unverified (KI-53). **Not production-ready** | 1043 tests pass; `SECURITY_AUDIT_6d.md` |
| 6e readiness gate (done, 2026-11-23, **gate NOT passed**) | Safety text now survives business-limit, database and engine failures (R1); systematic tenant-isolation tests; end-to-end emergency workflow tests; KI-52 investigated; KI-55 design. Hosted D1 and real delivery verification blocked by missing access/provider (KI-60, KI-61) | 1067 tests pass; `PRODUCTION_READINESS_GATE.md`, `ALERT_FLOOD_PROTECTION.md` |
| 7 website chat widget (built, tests pass, 2026-11-24, **not deployed**) | Embeddable widget + `/widget.js` + `/api/widget/config`, honest failure states, emergency safety text on every failure path, recovery/restart/accessibility/phone layout, install guide, reproducible conversation evaluation (found and fixed name-capture, repetition, context defects) | Browser, server and evaluation tests pass; see `WIDGET.md`, `CONVERSATION_EVAL.md`. Not hosted; mock AI only |
| 7b independent adversarial audit (done, 2026-11-24) | Adversarial conversation/widget/tenant testing plus an independent reviewer; 20+ confirmed defects fixed with regression tests | `WIDGET_AUDIT_7B.md`. Unresolved: KI-62 to KI-68 and earlier KI-55/59/52/60/61/46. **Not production-ready.** Next milestone candidates need founder decisions (hosting, real provider, languages, address, idempotency key) |
| 7c (in progress; CI and edge-case verification) | Stage 6 integration line already contains migrations 0009/0013 for entitlements and idempotent usage-event receipts, tenant-bound default-deny resolver, per-business overrides, atomic usage counters, date-bounded analytics API, and dashboard analytics view. The separate `codex/stage-7c-wip` branch contains additional Spanish/mixed-intent/address/idempotency changes with schema and behavior conflicts. | Verify entitlement/usage/analytics tests and fresh-database migrations; reconcile only non-conflicting language/intake improvements from the WIP branch. See `STAGE7_ENTITLEMENTS_ANALYTICS.md`, `STAGE7C_RECONCILIATION.md`, and `STAGES_7_8_9_EXECUTION.md`. No billing or plan gating activated. |
| 8 (in progress) | Security hardening, privacy/tenant-isolation regression matrix, abuse controls, backup/restore drills, operational runbooks, readiness report | Full automated matrix passes; isolated restore drill succeeds; hosted recovery is separately verified or explicitly blocked. See `STAGE8_BACKUP_RESTORE_RUNBOOK.md`. |
| 9 (approved scope; not started) | Controlled launch preparation only: provider/model review, customer onboarding, human reviews, measured costs, bounded pilot design, rollback and go/no-go | All external evidence gates pass and the founder separately authorizes any launch. See `STAGE9_CONTROLLED_LAUNCH.md`. Stage 9 completion is not launch authorization. |

## Stage 4 (done, 2026-11-18): notifications and human handoff

Provider-independent notifier adapter with a mock default, outbox with idempotency, retries and priorities, honest delivery statuses, handoff requests, emergency escalation, scheduled recovery. 574 tests pass. No real email/SMS provider exists. Carried forward: KI-18, KI-22 to KI-29.

## Stage 5 (done, 2026-11-19): owner accounts, contact verification, dashboard

Demo authentication with real logic and a mock mailer, roles, tenant-checked dashboard API and UI, simulated contact verification, settings feeding the verified knowledge base. Not production-ready (see `SECURITY.md`).

## Current execution boundary

Founder approval covers engineering preparation for Stages 7–9 only. It does NOT authorize paid services, live provider sends, public deployment, billing, production database changes, or processing real customer data. Remaining founder-assisted gates: Cloudflare authentication and isolated hosted validation (KI-60/KI-30); provider and test-recipient approval for real email (KI-61); provider/key/cost/privacy approval for live AI evaluation; and access to qualified plumbing/Spanish reviewers plus manual accessibility testers. Continue all safe local engineering while those gates are pending.

## Future improvements (not scheduled after Stage 9)

- Real billing integration (requires approval).
- Real SMS/email providers (requires approval).
- Calendar integration for real appointment booking.
- Additional industries via new industry packs (HVAC, electrical, etc.).
- Semantic search in the knowledge base if simple retrieval proves insufficient.
- Voice or phone-call channel.
- Owner-recorded job outcomes for richer (clearly labeled) reporting.
