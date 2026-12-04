# LATCHLINE subscription tiers

Status: **defined and seeded; no businesses are assigned and the tiers are not ready to sell**.

This document is the product and engineering contract for the three proposed plumbing-business tiers. Prices are monthly and provisional until measured AI, messaging, hosting, and support costs are known.

## Customer-facing plan comparison

| Capability | Essential — $100/month | Growth — $150/month | Elite — $200/month |
|---|---|---|---|
| Website AI receptionist | Included | Included | Included |
| Emergency recognition and deterministic safety guidance | Always included | Always included | Always included |
| Emergency human handoff | Always included | Always included | Always included |
| Lead capture | Standard | Advanced | Advanced |
| Customer conversation languages | English | English + Spanish | English + Spanish |
| Customer follow-up | One configurable follow-up | Multiple configurable steps | Conditional follow-up paths |
| Staff routing | One configured destination | Multiple configured destinations | Routing by service category and urgency |
| Analytics | Lead totals and statuses | Daily activity, categories, emergencies, status breakdowns | Expanded analytics plus staff/follow-up outcomes when reliably instrumented |
| Customization | Business identity, greeting, contact details | Expanded tone, service-area, and intake settings | Advanced conversation, routing, and workflow settings |

All tiers use the same core AI engine, emergency rules, privacy controls, and safety standards. Higher prices purchase additional workflow and business-management capabilities, never a less restricted or less safe AI.

## Exact feature definitions

- **Standard lead capture:** service category, issue description, urgency, and one contact method.
- **Advanced lead capture:** standard fields plus structured service address, preferred contact method, and preferred service window when supplied. LATCHLINE must still request only information needed for the service.
- **Basic follow-up:** one configurable follow-up after a lead has been successfully saved.
- **Expanded follow-up:** multiple configurable follow-up steps with business-approved timing.
- **Advanced follow-up:** conditional paths based on service category and lead status, and stop-on-reply behavior.

All customer follow-up must use a contact method the customer supplied for this request, respect applicable consent and opt-out requirements, stop after a reply or opt-out, and never imply that a message was sent unless the provider confirms delivery. Follow-up is not permission to send marketing.
- **Single routing:** one configured business destination.

Staff routing destinations are configured by the business and remain private to that tenant. Routing failures must be surfaced honestly and must not silently discard an emergency.
- **Multiple routing:** multiple configured staff destinations.
- **Advanced routing:** route by service category and urgency to configured staff destinations, with a safe fallback.
- **Basic analytics:** lead totals, current statuses, and a simple date-range view.
- **Expanded analytics:** daily activity, service categories, emergency counts, and lead-status breakdowns.
- **Advanced analytics:** expanded analytics plus staff-routing and follow-up outcomes only after those events are reliably instrumented. Never infer revenue or job value.
- **Customization:** business-specific settings remain bounded by platform safety, privacy, and tenant-isolation rules.

The machine-readable definitions live in `src/billing/plans.js`. The database catalogue is seeded by migration `0014_seed_plan_catalogue.sql`. Keep both in sync and test them together.

## Usage and fair-use policy

- Do not advertise fixed monthly conversation buckets.
- No automatic conversation hard cap and no overage billing are enabled.
- Track actual usage, model/provider cost, latency, and failures internally.
- Investigate unusual usage or abuse transparently; contact the business before any plan or service change. No surprise charges.
- Do not claim unlimited capacity. Fair use is a transparent operational safeguard, not a hidden quota.

## Payment and emergency rules

- A live website AI receptionist runs only while that business has a payment-confirmed active subscription and a valid current billing period.
- Missing, trial, paused, cancelled, expired, or invalid subscription state pauses the AI receptionist until trusted billing confirms payment again.
- Emergency deterministic safety guidance remains available as a non-AI fallback. It must not capture a lead or claim that a plumber was notified.
- No payment provider, checkout, or trusted billing webhook is connected by this tier work. The current paid-access check reads subscription state; it does not itself detect a card failure or confirm a payment.
- No public customer endpoint may assign a plan, mark an account paid, or reactivate a subscription.

## Engineering and launch status

| Area | Status |
|---|---|
| Three plan definitions and provisional prices | Defined in source |
| Database plan catalogue | Seeded by migration 0014; no business subscriptions are assigned |
| Tenant-scoped entitlement lookup | Implemented; values support switches, capability levels, and language arrays |
| Business overrides | Must not bypass missing/cancelled subscriptions or inactive plans |
| Emergency safety and handoff | Platform-level guarantees, not overrideable by a tier |
| Essential lead capture | Live-mode intake resolves the tenant's lead_capture entitlement; Essential requests issue, one contact method, and urgency, derives a conservative plumbing issue category, and does not prompt for structured address/name/ZIP; explicitly labelled address text is removed from the issue field when detected |
| Growth and Elite lead capture | Advanced entitlement enables optional structured address capture plus explicit customer-provided preferred contact channel and preferred time; these preferences are persisted and read back |
| Analytics tier access | Server-side paid-subscription gate and basic/expanded/advanced response shaping implemented; tests added, CI still pending |
| Advanced analytics outcomes | Owner-entered won/lost counts exist; routing/follow-up outcome instrumentation remains unbuilt |
| Spanish quality, automated follow-up, multiple/conditional routing, advanced analytics, expanded customization | Product work and verification still required |
| Live AI provider, payment provider, checkout, payment webhook | Not activated by this tier work |
| Customer-facing pricing page and paid onboarding | Not ready; do not advertise or sell these tiers yet |

## Release gates before selling

1. Complete and test each feature listed in the customer-facing matrix. Do not expose a feature as included while it is still a mock, a design, or an unverified integration.
2. Add end-to-end tests proving each assigned plan receives exactly its own feature values, and a tenant cannot read or alter another tenant's plan.
3. Test upgrades, downgrades, cancellation, expiration, payment failure, reactivation, and invalid/missing billing periods once a trusted billing provider is approved.
4. Verify that changing an entitlement override cannot grant access to an inactive or unpaid subscription.
5. Verify emergency safety and honest human handoff across every plan and unpaid state.
6. Measure provider and infrastructure costs before treating the proposed prices as sustainable.
7. Obtain a separate explicit founder go/no-go before checkout, paid customer onboarding, or production launch.

## Database behavior

Migration 0014 creates or updates the three reusable plan rows and their entitlement values only. It does not insert a row into `business_subscriptions`, assign a customer, start a trial, activate billing, or create payment credentials. Plan catalogue rows being marked active means the definitions are available to the application; it does not mean any business has an active subscription.

## Tier completion gates (must pass before a tier is sold)

The plan catalogue and entitlement resolver are foundations, not proof that every listed capability is delivered. A capability is not considered included in a sellable tier until all of the following are true:

1. Its server-side service checks the tenant's resolved entitlement; hiding a button in the browser is not enforcement.
2. The service validates business-owned configuration and rejects cross-tenant identifiers.
3. Success and failure outcomes are persisted accurately; no message, notification, appointment, or handoff is described as completed without provider confirmation.
4. Automated tests cover every tier boundary, missing/cancelled/inactive subscription, explicit overrides, tenant isolation, retries, and provider/database failure paths.
5. The business dashboard exposes only the settings and outcomes actually supported by that tier.
6. Documentation and the feature-status table match the tested implementation.

### Current release checklist

- [x] Canonical Essential, Growth, Elite catalogue and provisional prices.
- [x] Seeded plan rows and entitlement values; migration creates no subscriptions.
- [x] Tenant-scoped default-deny entitlement resolution and platform-level emergency safety.
- [x] Live-AI receptionist is fail-closed unless subscription status and billing period are valid.
- [x] Server-side lead_capture entitlement enforcement in live mode; Essential core intake and Growth/Elite advanced address/preference capture are covered by passing CI tests.
- [x] Server-side language entitlement enforcement: Essential blocks Spanish intake before conversation persistence; Growth/Elite permit Spanish (automated tests added).
- [ ] Native-speaker Spanish quality review across ordinary, emergency, and failure conversations.
- [~] Consent-first follow-up foundation: tenant-scoped explicit-consent records, plan-limited scheduling, no emergency follow-ups, paid-subscription gate, consent-epoch idempotency, leased atomic claims, bounded retries, provider-acceptance vs confirmed-delivery states, and website-chat reply/STOP cancellation are implemented with repository tests. An explicit customer YES now automatically queues the plan's default sequence: Essential 1 follow-up at 24 hours; Growth 3 at 24 hours, 3 days, and 7 days; Elite 5 at 24 hours, 3 days, 7 days, 14 days, and 30 days. Business owners can save tenant-scoped timing from the dashboard; the API enforces each paid tier's exact sequence count, increasing intervals, and 5-minute to 30-day bounds. Elite can also configure up to ten conditional paths by service category and lead status; a matching path is selected only after explicit customer consent, otherwise Elite defaults apply. A mock-only dispatcher and deterministic simulated provider exercise claim, accept, retry, and delivery transitions; real providers are rejected before any job is claimed. Expired in-flight leases fail as delivery_unknown rather than being blindly resent. Only an exact YES creates consent and schedules jobs; a phone-call preference is not treated as SMS consent. Remaining for production delivery: authenticated provider delivery callbacks, inbound SMS/email reply/STOP webhooks, controlled production scheduler, and a separately approved real provider integration. The dashboard timing editor and mock-only branch selection are implemented; no real provider is enabled. Real provider sends remain disabled.
- [x] Growth multiple-destination routing to all verified business contacts for normal saved leads (automated repository test passes).
- [x] Elite category/urgency routing engine, tenant-scoped contact rules, and all-verified fallback when no rule matches (migration 0015; repository tests pass).
- [x] Owner-only API for configuring Elite contact category/urgency rules (verified contact, active paid Elite entitlement, tenant scope, and audit actor checked).
- [x] Business dashboard controls to view and edit Elite category/urgency rules for verified contacts (paid Elite access only; dashboard hides controls when paid access is inactive).
- [ ] Named staff roles/assignments and manual browser accessibility review.
- [x] Tier-specific customization controls and server-side validation: Essential business identity/greeting/contact details; Growth adds services, service area, holiday/after-hours policy, human escalation, and bounded tone; Elite adds pricing, fees, and appointment policy. API rejects settings outside the assigned entitlement. Tests pass.
- [x] Server-side analytics entitlement enforcement and tier-specific basic/expanded/advanced response shaping (new tests added; CI verification pending).
- [x] Elite analytics now reports recipient-level notification outcomes by channel/status and consented follow-up outcomes by channel/status without exposing recipient addresses or message content. Tests pass.
- [x] Full CI passing on commit c09ef79 (1,384 tests passed, 0 failed, including Playwright/Chromium browser tests). Manual browser/accessibility review remains a release gate.
- [ ] Hosted D1/runtime verification and security review of the final integrated changes.
- [ ] Trusted billing provider/webhook, checkout, and payment lifecycle verification before accepting money.

Until every applicable release gate is checked, these are proposed plans and must not be advertised as fully delivered or sold.
