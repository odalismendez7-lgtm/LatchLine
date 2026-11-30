# LATCHLINE bounded pilot test plan

Status: draft for a future founder-approved pilot. This plan does not authorize a live pilot, public deployment, or use of real customer data.

## Pilot objective

Determine whether the website widget reliably turns a plumbing inquiry into an accurately recorded lead and a human follow-up task, without inventing business facts, losing emergency safety guidance, or exposing one business's data to another.

## Phase 0 — synthetic-only rehearsal

Use two synthetic plumbing businesses with different service areas, contact channels, and verified knowledge. No real customer data or live notifications.

Test:
1. Normal service inquiry and minimal progressive contact capture.
2. Customer declines name or phone; system does not pressure for unrelated data.
3. In-area and out-of-area ZIP/address.
4. Mixed-intent messages and corrections.
5. English and Spanish messages, including language switching.
6. Emergency categories, negation, repeated emergency, long voice transcription, and uncertainty.
7. AI/provider outage, database outage, rate limit, idempotency replay, and unknown save outcome.
8. Notification queued, provider accepted, delivery confirmed, delivery failed, and unconfirmed.
9. Human handoff request and after-hours behavior.
10. Cross-business hostile IDs, search, export, dashboard, and widget configuration.
11. Widget restart, lost response, manual retry, offline state, and mobile layout.
12. Retention, export, deletion, backup, and restore.

## Phase 1 — controlled test account

Only after separate approval:
- Use a business-owned test inbox and test phone, not a customer's contact information.
- Use a private test website or staging origin.
- Send clearly labeled test inquiries.
- Confirm a real notification with the provider's authoritative delivery event.
- Verify provider retries and idempotency do not create duplicate human alerts.
- Stop immediately if a message reaches an unintended recipient or a status is overstated.

## Metrics

Record:
- Inquiry completion rate and lead completeness (without collecting extra personal data).
- Correctness of business facts against the verified knowledge base.
- Emergency detection and safety-response pass rate by category.
- False emergency rate and missed emergency examples.
- Human handoff success and time-to-acknowledgment, if measurable.
- Save/send status honesty under failures.
- Duplicate leads/notifications after retries.
- Tenant-isolation regression outcomes.
- Widget errors, latency, and provider failures.
- Cost per conversation and per business, with assumptions and actual measured usage separated.

Do not optimize completion rate at the expense of safety, honesty, privacy, or emergency escalation.

## Stop conditions

Stop the pilot and disable new intake if:
- Any cross-business data leak or unauthorized mutation occurs.
- Emergency safety text is missing or misleading.
- A lead is reported saved when persistence is not confirmed.
- A notification is shown as delivered without provider confirmation.
- A real customer message is sent to an unintended contact.
- Restore, deletion, or privacy export cannot be verified.
- A qualified reviewer identifies unsafe emergency wording.
- The business cannot staff or monitor its stated handoff path.

## Pilot completion report

Include exact commit, environment, test period, synthetic vs live data classification, metrics, incidents, known limitations, cost evidence, stop-condition events, and a GO/NO-GO recommendation. The founder must make a separate written launch decision.
