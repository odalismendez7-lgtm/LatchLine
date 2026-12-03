# Stage 7C reconciliation with the Stage 6 line (status: NOT merged, plan only)

Checked 2026-11-30 with `node scripts/check-migration-conflicts.mjs origin/codex/stage-7c-wip` (read-only).

## Facts
- Stage 7C is backed up, unreviewed and uncommitted-before-backup, as commit `4111973` on `codex/stage-7c-wip` (based on `d02f2db`).
- The Stage 6 line (`codex/latchline-completion` -> `codex/idempotency-ownership-fencing` -> PR #3) has migrations 0006-0012.
- **Number collisions:** 0006 (`message_receipts` vs `chat_request_dedup`) and 0007 (`lead_service_location` vs `chat_request_payload_hash`).
- **No table or column name is created by both** (7C adds `leads.address`/`leads.unit`; Stage 6 adds `leads.address_line1/line2/city/state`), so SQL would not clash by name. The clash is in *meaning*: two idempotency designs and two address designs.
- 16 source/test files are changed by both lines. A trial three-way merge produced about 38 conflict hunks in `app.js`, `tenant.js`, `engine.js`, `phrases.js`, `widget.src.js` and four tests. It was abandoned (never pushed) once the brief changed; it was NOT finished or fully tested.

## Recommended resolution (decisions for the founder, nothing here is applied)
1. **Idempotency: keep Stage 6** (`Idempotency-Key`, `chat_request_dedup`, claim tokens, cascade, 24 h purge). Drop 7C's `message_receipts` and `clientMessageId`. The widget already sends the key (7C's widget also keeps the conversation id fixed per attempt; port that detail).
2. **Address: keep Stage 6** structured columns. Drop 7C's `address`/`unit` columns and its post-save address offer.
3. **Keep from 7C:** the Spanish catalogs and `phrases.parity` test, mixed-intent splitting, `preferLanguage` in the emergency detector, widget language switching. Port Stage 6's Spanish address prompts into the 7C catalog.
4. **Migrations:** 7C must be renumbered to start at 0013 (never edit 0006-0012, they may already be applied somewhere). Because 7C's two migrations would be dropped, the 7C merge may need no migration at all.
5. After merging, re-run the full suite, `scripts/check-migration-conflicts.mjs`, and a fresh-database migration test.
