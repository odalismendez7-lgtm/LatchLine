import { test } from "node:test";
import assert from "node:assert/strict";
import { PLAN_CATALOG, getPlan, listPlans, USAGE_POLICY, resolveAlwaysOnFeature } from "../src/billing/plans.js";

test("catalogue exposes the founder's three provisional monthly prices", () => {
  assert.deepEqual(listPlans().map((p) => [p.id, p.priceCents]), [
    ["essential", 10000], ["growth", 15000], ["elite", 20000],
  ]);
  assert.ok(listPlans().every((p) => p.provisional === true && p.currency === "USD"));
});

test("every tier keeps emergency safety and human handoff enabled", () => {
  for (const plan of listPlans()) {
    assert.equal(plan.features.emergency_safety, true);
    assert.equal(plan.features.emergency_handoff, true);
    assert.equal(plan.features.website_receptionist, true);
  }
});

test("higher tiers expand capabilities without creating separate AI engines", () => {
  assert.deepEqual(PLAN_CATALOG.essential.features.languages, ["en"]);
  assert.deepEqual(PLAN_CATALOG.growth.features.languages, ["en", "es"]);
  assert.equal(PLAN_CATALOG.growth.features.analytics, "expanded");
  assert.equal(PLAN_CATALOG.elite.features.analytics, "advanced");
});

test("usage policy tracks costs internally without public hard caps or overage billing", () => {
  assert.equal(USAGE_POLICY.customerFacingConversationCap, null);
  assert.equal(USAGE_POLICY.automaticHardBlockEnabled, false);
  assert.equal(USAGE_POLICY.overageBillingEnabled, false);
  assert.equal(USAGE_POLICY.emergencySafetyGatedByPlan, false);
});

test("unknown plan identifiers fail closed", () => {
  assert.equal(getPlan("unknown"), null);
  assert.equal(getPlan(null), null);
});

test("emergency safety and handoff cannot be disabled by plan or business overrides", () => {
  for (const feature of ["emergency_safety", "emergency_handoff"]) {
    assert.deepEqual(resolveAlwaysOnFeature(feature), {
      allowed: true, value: true, source: "platform_safety",
    });
  }
  assert.equal(resolveAlwaysOnFeature("advanced_analytics"), null);
});
