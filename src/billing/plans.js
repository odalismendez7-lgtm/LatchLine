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
