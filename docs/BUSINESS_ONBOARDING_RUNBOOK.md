# LATCHLINE business onboarding runbook

Status: internal preparation guide only. Do not onboard a live business or connect a public website without separate founder approval.

## Purpose

Set up one plumbing business's verified operating information so the widget can answer only what the business has confirmed and collect only what workers need to follow up.

## Information the business must verify

### Business identity and contact
- Legal or trading name to display.
- Business-controlled contact channel(s) for lead and emergency notifications.
- A named human/team responsible for monitoring alerts and handoffs.
- Normal response hours and what happens outside those hours.
- A backup contact/route if the primary channel is unavailable.

### Services and service area
- Plumbing services actually offered.
- Services explicitly not offered.
- Cities/ZIP codes served, and exclusions.
- Residential/commercial scope.
- Any limitations that require a human assessment.

### Hours and scheduling
- Normal business hours and holidays.
- Whether after-hours calls are monitored.
- Whether appointments are actually bookable through LATCHLINE. Default: no booking capability and no promise of availability.
- Whether dispatch is available. Default: no dispatch claim.

### Emergency procedures
- Business-provided emergency instructions, reviewed by a qualified plumbing professional before customer display.
- Clear escalation route to a human.
- Confirm that the system does not replace 911 or local emergency services.
- Test every supported emergency category and all failure/offline paths.
- Do not invent instructions, arrival times, or dispatch promises.

### Website installation
- Exact website origins authorized by the business.
- Widget script installed only on those origins.
- Site key delivered privately to the business; it is public-facing configuration, not a secret or authorization token.
- Test the widget from the actual website origin and confirm that a different origin cannot use the business configuration.

## Data-minimization rules

- Ask first what kind of help is needed; collect only the contact details the business needs to follow up.
- Do not ask for passwords, payment-card details, government IDs, dates of birth, or unrelated personal details.
- A street address is optional unless it is necessary to arrange service; explain why it is requested.
- Do not reuse one business's customer data, knowledge, contacts, or analytics for another business.
- Do not put real customer information into test scripts, screenshots, GitHub issues, or logs.
- Keep the approved 12-month post-activity retention rule and 24-hour stored-reply ledger purge; verify deletion/export behavior before any live pilot.

## Pre-pilot verification

- [ ] Owner has verified all displayed business facts.
- [ ] Service area and exclusions tested with in-area and out-of-area examples.
- [ ] Emergency procedures professionally reviewed.
- [ ] Human escalation contact and response ownership confirmed.
- [ ] Notification contact is genuinely verified through a real provider before any live use.
- [ ] Allowed website origins are exact and tested.
- [ ] Tenant isolation tested with a second synthetic business.
- [ ] Widget tested on mobile, desktop, keyboard, and screen reader.
- [ ] Spanish flow reviewed by a native speaker before being offered as a supported language.
- [ ] Business understands that the assistant cannot book, dispatch, or guarantee response times unless those capabilities are separately implemented and verified.

## Stop conditions

Do not activate a business if any service fact is unverified, emergency guidance is unreviewed, no human owns the handoff, the provider cannot prove delivery semantics, or the business expects the AI to dispatch or book jobs when the product cannot do so.
