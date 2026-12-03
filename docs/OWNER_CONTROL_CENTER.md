# LATCHLINE Owner Control Center

Status: planned engineering milestone; not implemented or live.

## Purpose

A private, mobile-friendly operator dashboard for the LATCHLINE founder. It is separate from each plumbing business's own dashboard. It must report real persisted operational data and must never display fabricated/demo metrics as live results.

## Initial sections

1. **System health:** API/worker availability, database health, provider health, latency, deploy/version information, and incident history.
2. **AI quality:** reproducible synthetic evaluation runs, pass/fail by scenario, regression history, language coverage, and human-review status.
3. **Emergency reliability:** emergency detection results, safety fallback counts, handoff creation, notification queue state, and confirmed delivery outcomes. Never imply delivery from queue creation.
4. **Errors and investigations:** sanitized error codes, frequency, affected component, first/last seen, severity, and linked regression test. Avoid storing customer message bodies in this view by default.
5. **Business accounts:** business status, assigned plan, membership/role health, configured providers, and account-level usage summaries.
6. **Usage and unit economics:** conversation counts, provider/model usage, measured cost by business and plan, cost per conversation, and gross margin estimates with clearly stated assumptions.
7. **Security and privacy:** tenant-isolation alerts, authentication anomalies, access/audit events, retention/deletion jobs, and backup/restore evidence.

## Access and privacy requirements

- Founder/admin access requires strong authentication and a dedicated least-privilege role.
- Every owner-console access and administrative action is audit logged.
- Cross-tenant aggregates are permitted only when they do not expose customer-identifying content.
- Do not create unrestricted browsing of private customer conversations. Any exceptional support access must be explicit, time-bounded, justified, and audited.
- Never expose secrets, provider keys, passwords, raw session tokens, or full payment details.
- Error reports and telemetry must redact phone numbers, emails, street addresses, and message bodies unless a narrowly scoped, approved diagnostic workflow requires otherwise.
- The business dashboard remains tenant-scoped and must not expose owner-console data.

## Build sequence

1. Define a typed/validated telemetry event contract and tenant-safe aggregate queries.
2. Instrument health, latency, provider usage/cost, and structured error events.
3. Add synthetic AI evaluation history and regression comparisons.
4. Build owner-only API endpoints with role checks and audit events.
5. Build the responsive UI and empty/error/loading states.
6. Test cross-tenant access, role escalation, redaction, and audit completeness.

## Explicit non-goals

- No live billing controls or payment processing.
- No one-click production deployment or provider activation.
- No unrestricted transcript viewer.
- No claim of AI quality based solely on conversation volume or a green uptime indicator.
