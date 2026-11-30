# Stage 8 — backup and restore runbook

Last updated: 2026-11-30
Status: procedure draft. No hosted backup or restore has been performed.

## Safety rules

- Never put a production database export, customer record, secret, API token, or backup file in Git.
- Never test restore over the live database.
- Restore only into a newly created, isolated test database with access restricted to the operator.
- Do not use real customer data for the first drill. Use synthetic fixtures only.
- Record the database name/ID only in a private operational record, not in this repository.
- A backup is not verified until a restore succeeds and the restored data is checked.

## Recovery objectives (initial engineering targets, not contractual promises)

- Target recovery point: use the platform's available point-in-time recovery window; current research records D1 Time Travel as 7 days on Free and 30 days on Paid. Re-verify current limits and account configuration before relying on them.
- Target recovery time: measure during the drill; do not promise an RTO until multiple drills establish it.
- Customer communications: if recovery is needed, tell affected businesses what is known, what is not known, and whether messages/leads may be missing. Never claim a lead or alert was recovered unless verified.

## Local isolated drill

1. Use the repository's documented local development setup and a disposable local database directory.
2. Apply all migrations to an empty database.
3. Insert only synthetic fixture data for two businesses, including a lead and notification for each.
4. Capture the schema migration list and row counts for each tenant.
5. Create a database copy using a supported SQLite backup mechanism. Do not copy a live WAL database while writes are active.
6. Close the original database cleanly.
7. Restore the copy to a different temporary path; never overwrite the original.
8. Open the restored copy and verify:
   - schema migration ledger is complete and each migration appears once;
   - SQLite integrity check reports `ok`;
   - foreign keys are valid;
   - each synthetic business can read only its own fixture data through the tenant repository;
   - the expected leads, notification states, audit rows, and retention timestamps are present;
   - no extra fixture or unexpected customer-like data exists.
9. Run the relevant test suite against the restored database.
10. Record elapsed backup/restore time, database size, test output, failures, and environment in `TEST_CASES.md`.
11. Delete the temporary restored and backup files securely after evidence has been recorded. Do not commit them.

If the selected SQLite library or tool does not provide a reliable online backup operation, stop and choose a documented supported method; do not improvise by copying active database/WAL files.

## Hosted Cloudflare D1 drill (blocked)

Do not run until the founder has authenticated Wrangler and approved a disposable database. Then:

1. Create a new, explicitly named test D1 database; do not bind or point it at production.
2. Apply migrations to the empty test database and verify the migration ledger.
3. Seed synthetic-only records for two test tenants.
4. Confirm tenant-isolation tests against the hosted database.
5. Confirm a recovery point exists and record the provider's documented restore command/point selection for the current Wrangler version.
6. Restore to a separate disposable database or use the provider-supported restore workflow without overwriting any live database.
7. Verify schema, integrity, row counts, tenant isolation, notification state, and application health.
8. Delete disposable test resources after the drill and verify they are no longer reachable.

The exact D1 restore command must be confirmed against current Cloudflare documentation and the installed Wrangler version immediately before the drill. Do not copy a remembered command blindly.

## Incident sequence

1. Declare incident and identify affected environment/businesses.
2. Stop risky writes or dispatch only if doing so is safer; preserve emergency safety replies and honest failure messaging.
3. Capture minimal diagnostic evidence without customer message content or secrets.
4. Identify last known-good recovery point and likely data-loss window.
5. Restore into isolation first; validate schema and tenant isolation.
6. Obtain explicit owner approval before any production restore or destructive action.
7. Reconcile queued/sent notifications carefully to avoid duplicate customer messages.
8. Verify health and tenant boundaries before reopening traffic.
9. Notify affected businesses with verified facts and remaining uncertainty.
10. Record timeline, cause, impact, data-loss window, and follow-up tests.

## Drill record template

- Date/time and operator:
- Environment and tool versions:
- Synthetic fixture version:
- Backup mechanism / recovery point:
- Source and restored database identifiers (private record only):
- Backup duration / restore duration / sizes:
- Migration ledger result:
- Integrity and foreign-key results:
- Tenant-isolation results:
- Application tests:
- Notification reconciliation result:
- Data-loss window:
- Deviations, residual risks, and cleanup confirmation:
