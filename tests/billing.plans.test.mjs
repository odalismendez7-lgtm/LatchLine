import { test } from "node:test";
import assert from "node:assert/strict";
import { PLAN_CATALOG, PLAN_FEATURE_DEFINITIONS, getPlan, listPlans, USAGE_POLICY, resolveAlwaysOnFeature } from "../src/billing/plans.js";
import { SqliteAdapter } from "../src/db/sqlite-adapter.js";
import { migrate } from "../src/db/migrate-node.js";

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

test("tier levels have precise customer-facing definitions", () => {
  assert.match(PLAN_FEATURE_DEFINITIONS.website_receptionist, /payment-confirmed active subscription/i);
  assert.match(PLAN_FEATURE_DEFINITIONS.emergency_safety, /remains available even when paid AI access is paused/i);
  assert.match(PLAN_FEATURE_DEFINITIONS.emergency_handoff, /never claim a person was notified/i);
  assert.match(PLAN_FEATURE_DEFINITIONS.lead_capture.standard, /service category.*issue description.*urgency/i);
  assert.match(PLAN_FEATURE_DEFINITIONS.lead_capture.advanced, /structured service address/i);
  assert.match(PLAN_FEATURE_DEFINITIONS.follow_up.basic, /One configurable follow-up/i);
  assert.match(PLAN_FEATURE_DEFINITIONS.follow_up.expanded, /Multiple configurable follow-up steps/i);
  assert.match(PLAN_FEATURE_DEFINITIONS.follow_up.advanced, /Conditional follow-up paths/i);
  assert.match(PLAN_FEATURE_DEFINITIONS.staff_routing.advanced, /service category and urgency/i);
  assert.match(PLAN_FEATURE_DEFINITIONS.analytics.advanced, /reliably instrumented/i);
  assert.match(PLAN_FEATURE_DEFINITIONS.languages.es, /native-speaker quality review/i);
});

test("tier feature levels progress without reducing core safety", () => {
  assert.equal(PLAN_CATALOG.essential.features.follow_up, "basic");
  assert.equal(PLAN_CATALOG.growth.features.follow_up, "expanded");
  assert.equal(PLAN_CATALOG.elite.features.follow_up, "advanced");
  assert.equal(PLAN_CATALOG.essential.features.staff_routing, "single");
  assert.equal(PLAN_CATALOG.growth.features.staff_routing, "multiple");
  assert.equal(PLAN_CATALOG.elite.features.staff_routing, "advanced");
  for (const plan of listPlans()) {
    assert.equal(plan.features.emergency_safety, true);
    assert.equal(plan.features.emergency_handoff, true);
  }
});

test("database catalogue exactly matches the source plan definitions", async () => {
  const db = new SqliteAdapter(":memory:");
  migrate(db);
  for (const plan of listPlans()) {
    const stored = await db.first("SELECT name, display_price_cents, currency, active FROM plans WHERE id = ?", [plan.id]);
    assert.deepEqual(stored, {
      name: plan.name,
      display_price_cents: plan.priceCents,
      currency: plan.currency,
      active: 1,
    });
    const rows = await db.all("SELECT feature_key, value_json FROM plan_entitlements WHERE plan_id = ? ORDER BY feature_key", [plan.id]);
    const persisted = Object.fromEntries(rows.map((row) => [row.feature_key, JSON.parse(row.value_json)]));
    assert.deepEqual(persisted, plan.features, `${plan.id} database entitlements must match source catalogue`);
  }
  assert.equal((await db.first("SELECT COUNT(*) AS count FROM business_subscriptions")).count, 0);
});
