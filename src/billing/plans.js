// LATCHLINE plan catalogue.
//
// Commercial defaults only: these prices and feature bundles are provisional.
// This module does not assign plans, enforce usage limits, start billing, or
// authorize a provider. All safety and emergency capabilities are shared.
export const PLAN_CATALOG = Object.freeze({
  essential: Object.freeze({
    id: "essential",
    name: "Essential",
    priceCents: 10000,
    currency: "USD",
    provisional: true,
    features: Object.freeze({
      website_receptionist: true,
      emergency_safety: true,
      emergency_handoff: true,
      lead_capture: "standard",
      languages: Object.freeze(["en"]),
      follow_up: "basic",
      staff_routing: "single",
      analytics: "basic",
      customization: "basic",
    }),
  }),
  growth: Object.freeze({
    id: "growth",
    name: "Growth",
    priceCents: 15000,
    currency: "USD",
    provisional: true,
    features: Object.freeze({
      website_receptionist: true,
      emergency_safety: true,
      emergency_handoff: true,
      lead_capture: "advanced",
      languages: Object.freeze(["en", "es"]),
      follow_up: "expanded",
      staff_routing: "multiple",
      analytics: "expanded",
      customization: "expanded",
    }),
  }),
  elite: Object.freeze({
    id: "elite",
    name: "Elite",
    priceCents: 20000,
    currency: "USD",
    provisional: true,
    features: Object.freeze({
      website_receptionist: true,
      emergency_safety: true,
      emergency_handoff: true,
      lead_capture: "advanced",
      languages: Object.freeze(["en", "es"]),
      follow_up: "advanced",
      staff_routing: "advanced",
      analytics: "advanced",
      customization: "advanced",
    }),
  }),
});

// Precise meaning of the tier values. These definitions are product
// requirements, not a claim that every capability is already production-ready.
export const PLAN_FEATURE_DEFINITIONS = Object.freeze({
  website_receptionist: "Available only while a payment-confirmed active subscription has a valid current billing period.",
  emergency_safety: "Deterministic emergency safety guidance remains available even when paid AI access is paused.",
  emergency_handoff: "Human handoff is a baseline capability; never claim a person was notified unless delivery is confirmed.",
  lead_capture: Object.freeze({
    standard: "Capture service category, issue description, urgency, and one contact method.",
    advanced: "Capture the standard fields plus structured service address, preferred contact method, and preferred service window when supplied.",
  }),
  languages: Object.freeze({
    en: "Customer-facing conversations in English.",
    es: "Customer-facing conversations in English and Spanish, with native-speaker quality review before launch.",
  }),
  follow_up: Object.freeze({
    basic: "One configurable follow-up after a lead is successfully saved.",
    expanded: "Multiple configurable follow-up steps with business-approved timing.",
    advanced: "Conditional follow-up paths based on service category and lead status, with stop-on-reply behavior.",
  }),
  staff_routing: Object.freeze({
    single: "Route a saved lead to one configured business destination.",
    multiple: "Route a saved lead to all configured, verified business contact destinations.",
    advanced: "Route by service category and urgency to configured staff destinations, with a safe fallback.",
  }),
  analytics: Object.freeze({
    basic: "Lead totals, current statuses, and a simple date-range view.",
    expanded: "Daily activity, service categories, emergency counts, and lead-status breakdowns.",
    advanced: "Expanded analytics plus staff-routing and follow-up outcome reporting when those events are reliably instrumented.",
  }),
  customization: Object.freeze({
    basic: "Business name, approved greeting, contact details, and basic brand presentation.",
    expanded: "Expanded greeting, tone, service-area, and intake-flow settings.",
    advanced: "Advanced business-specific conversation, routing, and workflow configuration within platform safety rules.",
  }),
});

export function getPlan(planId) {
  return typeof planId === "string" && Object.hasOwn(PLAN_CATALOG, planId)
    ? PLAN_CATALOG[planId]
    : null;
}

export function listPlans() {
  return Object.values(PLAN_CATALOG);
}

// Usage is deliberately measured internally, not sold as a fixed message
// bucket. No public allowance or overage price is defined until provider costs
// are measured and the founder explicitly approves commercial terms.
export const USAGE_POLICY = Object.freeze({
  customerFacingConversationCap: null,
  internalMetrics: Object.freeze(["conversations", "provider_cost", "latency", "failures"]),
  overageBillingEnabled: false,
  automaticHardBlockEnabled: false,
  fairUseReviewRequired: true,
  emergencySafetyGatedByPlan: false,
});

// Safety-critical capabilities are platform guarantees, not subscription features.
// Callers must consult this before reading plan or business overrides.
const ALWAYS_ON_SAFETY_FEATURES = new Set(["emergency_safety", "emergency_handoff"]);

export function resolveAlwaysOnFeature(featureKey) {
  return ALWAYS_ON_SAFETY_FEATURES.has(featureKey)
    ? Object.freeze({ allowed: true, value: true, source: "platform_safety" })
    : null;
}
