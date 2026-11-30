# Stage 6 independent security review (partial)

Review baseline: `claude/stage6-finish` at `627e0aa9d01184e139513b30031818afc189ff52`.

This is a source-code review snapshot, not a penetration test, and not a production-readiness attestation. No real tenant data, live provider delivery, hosted database, or production deployment was used. The reviewer did not run the test suite in this environment.

## Areas inspected

- `src/dashboard/authz.js`: business authorization resolves a role for the authenticated user/business pair before constructing a tenant-bound `forBusiness` handle. Non-members return 404; role-denied requests return 403.
- `src/auth/permissions.js`: role/action matrix is explicit and deny-by-default.
- `src/dashboard/api.js`: mutating HTTP requests require an exact Origin match and a session CSRF token; JSON body size is bounded; business routes authorize before tenant data access.
- `src/db/tenant.js`: tenant handle binds business ID into data access; message/conversation/lead operations inspected use business predicates.
- `src/db/dashboard.js`: lead search/detail/export, conversation detail, and handoff queries inspected use the tenant-bound business ID.
- `src/util/redact.js` and `src/dashboard/authz.js`: Viewer role masks contact fields, free text, structured addresses, and event detail; message content is redacted.
- `src/db/members.js`: invitation roles exclude owner; last-owner demotion/removal guards are embedded in mutation predicates; audit insertion depends on guarded changes.
- `src/auth/repo.js` and `src/auth/service.js`: invitation acceptance appears guarded for expiry, revoked/used state and email ownership (service-level logic), but was not exhaustively audited.

## Positive controls observed (not independently exercised)

1. Tenant authorization is checked per request, rather than relying on client-side business IDs.
2. Tenant-specific repository methods bind the business ID in SQL.
3. The Viewer masking path excludes contact/address fields and strips lead event details; free-text fields/messages pass through shared redaction.
4. The HTTP dashboard layer uses exact-Origin and session-CSRF checks for mutating requests.
5. Role permissions are explicit and unknown actions are denied.
6. Team management uses guarded last-owner checks and invitation creation excludes the owner role.

## Remaining high-priority verification

These are required tests/reviews, not confirmed vulnerabilities:

- **Cross-tenant IDOR regression matrix:** For two businesses and each object type (lead, conversation, notification, invitation, member, contact, settings, audit, privacy export), assert foreign object IDs return no data and cause no mutation/audit side effects.
- **Viewer data leakage:** Test phone/email/address variants, international numbers, multiline text, encoded values, long digit sequences, street address variants and CSV/API responses; assert both result counts/search and displayed text cannot reconstruct hidden data.
- **Authorization revocation races:** Revoke or change a member's role while requests are in flight; confirm request semantics and tenant-bound operations do not permit unintended access after revocation.
- **Invitation race tests:** Simultaneous acceptance, expiry/revocation race, duplicate membership and email normalization cases.
- **Last-owner concurrency:** Two simultaneous demotions/removals must not strand a business with zero owners.
- **CSRF/cookie/proxy deployment review:** Verify secure-cookie selection, host/proxy trust assumptions, cross-origin behavior and deployment headers in the actual hosted environment.
- **Audit/event data minimization:** Review every event/audit payload for inadvertent customer details, especially historical values.
- **Notification provider semantics:** Provider acceptance vs delivery truth, retry/idempotency and no duplicate customer notifications.
- **Manual screen-reader/browser and native Spanish review:** not replaced by automated checks.

## Findings status

No confirmed cross-tenant exploit was established in this partial source inspection. This is not equivalent to a clean audit: the above test matrix remains outstanding and the review did not execute code or probe a hosted environment.

## Baseline limitation

This review was performed against the earlier `claude/stage6-finish` snapshot, not the later Stage 6 emergency-notification and Stage 7 integration line. Re-review changed files and rerun the expanded test matrix before any production decision.