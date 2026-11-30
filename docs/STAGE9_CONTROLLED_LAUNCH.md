# Stage 9 — controlled launch preparation checklist

Last updated: 2026-11-30
Status: preparation only. This document does not authorize a deployment, pilot, public website, billing, or customer data processing.

## 1. Hosting and account security
- [ ] Hosted Worker runtime validated on the chosen account/plan.
- [ ] Hosted D1 migrations, tenant isolation, failure behavior, and restore drill verified.
- [ ] Password hashing works at the required strength on the chosen runtime; no weaker fallback.
- [ ] Production secrets stored only in the platform secret store; rotation procedure tested.
- [ ] HTTPS, secure cookies, CORS, CSP, allowed origins, and security headers checked on the actual hostname.
- [ ] Cloudflare automatic build/deploy behavior understood; preview builds cannot unexpectedly deploy production.

## 2. AI and privacy
- [ ] Model and provider chosen after current cost and privacy review.
- [ ] Provider retention/training terms reviewed and recorded.
- [ ] Phone, email, and street address redaction tested at the actual provider boundary.
- [ ] Verified business knowledge is the only source for business-specific facts.
- [ ] Model cannot set lead status, promise dispatch/booking, or trigger privileged actions.
- [ ] Deterministic emergency detection and safety text work when the model is unavailable.
- [ ] Live evaluation includes adversarial, emergency, uncertainty, repetition, and bilingual cases.

## 3. Notifications and handoff
- [ ] Provider and sender domain approved by founder.
- [ ] Test recipient explicitly approved by founder.
- [ ] Real sends tested only in an isolated test account.
- [ ] Provider acceptance, delivery confirmation, bounce, timeout, retry, and duplicate behavior verified.
- [ ] A failed or unconfirmed notification is never shown as delivered.
- [ ] Human handoff ownership, response hours, escalation, and outage procedure documented.
- [ ] No live SMS until separately reviewed and approved.

## 4. Customer experience
- [ ] Business owner can set verified service areas, hours, emergency instructions, and service offerings.
- [ ] Website installation and allowed-origin setup are clear and tested.
- [ ] Widget works on supported real mobile and desktop browsers.
- [ ] Screen-reader and keyboard-only checks pass.
- [ ] English and Spanish conversation flows reviewed by qualified people.
- [ ] Emergency language reviewed by a qualified plumbing professional.
- [ ] Customers are asked only for information needed to arrange a response.

## 5. Commercial and operational
- [ ] Per-business low/typical/high operating costs measured.
- [ ] Usage limits and alert budgets set from measured cost, not guesses.
- [ ] Prices, payment fees, support time, refunds, and cancellation behavior reviewed.
- [ ] Privacy notice, retention/deletion behavior, terms, and support contact reviewed by appropriate professionals.
- [ ] Monitoring, alerting, incident response, backups, restore, and rollback tested.
- [ ] Pilot business consent, scope, success metrics, support hours, and stop conditions documented.

## 6. Pilot go/no-go
- [ ] One test business has explicitly agreed to a bounded pilot.
- [ ] Synthetic inquiries and test recipients used before any real inquiry.
- [ ] No unresolved high-severity tenant-isolation, emergency-safety, data-loss, or notification-integrity issue.
- [ ] Rollback and data deletion plan rehearsed.
- [ ] Founder has reviewed the evidence and signed a separate written go decision.

## Stop conditions
Stop and do not launch if any of the following occurs:
- Cross-business data can be read, changed, exported, or deleted.
- An emergency message loses safety guidance or falsely claims it was saved/sent.
- A notification is marked delivered without authoritative confirmation.
- A restore cannot be completed and validated.
- Password hashing or session security requires weakening.
- Provider terms, data handling, or actual operating costs are unknown.
- A human escalation path is not staffed or clearly disclosed.

## Launch decision record
- Decision: GO / NO-GO
- Date:
- Exact commit and deployed environment:
- Evidence reviewed:
- Known limitations accepted:
- Pilot scope and stop conditions:
- Founder authorization:
