// The founder's provisional tiers (2026-12-03): Essential $100, Growth $150, Elite $200. Code, the seeded database and the
// binding documents must agree, so a future edit cannot silently reintroduce the old $99/$199/$299 Starter/Growth/Pro.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SqliteAdapter } from "../src/db/sqlite-adapter.js";
import { migrate } from "../src/db/migrate-node.js";
import { PLAN_CATALOG, listPlans } from "../src/billing/plans.js";

const EXPECTED = { essential: ["Essential", 10000], growth: ["Growth", 15000], elite: ["Elite", 20000] };

test("the code catalogue has exactly the three founder tiers at the founder prices, all provisional", () => {
  assert.deepEqual(Object.keys(PLAN_CATALOG), ["essential", "growth", "elite"]);
  for (const p of listPlans()) { assert.deepEqual([p.name, p.priceCents], EXPECTED[p.id]); assert.equal(p.currency, "USD"); assert.equal(p.provisional, true); }
});

test("a fresh database seeds the same names and prices, and no other plan", async () => {
  const db = new SqliteAdapter(":memory:"); migrate(db);
  const rows = await db.all("SELECT id, name, display_price_cents FROM plans ORDER BY display_price_cents");
  assert.deepEqual(rows.map((r) => [r.id, r.name, r.display_price_cents]), Object.entries(EXPECTED).map(([id, [n, c]]) => [id, n, c]));
});

test("tiers never gate emergency safety or human handoff", () => {
  for (const p of listPlans()) { assert.equal(p.features.emergency_safety, true); assert.equal(p.features.emergency_handoff, true); }
});

test("binding docs name the current tiers and not the superseded $99/$199/$299 Starter/Pro", () => {
  for (const f of ["CLAUDE.md", "docs/PRODUCT_REQUIREMENTS.md"]) {
    const t = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
    assert.match(t, /\$100/); assert.match(t, /\$150/); assert.match(t, /\$200/);
    assert.doesNotMatch(t, /\$99\/\$199\/\$299|\| Starter \||\| Pro \|/, `${f} still shows the old tiers`);
  }
  const pp = readFileSync(new URL("../docs/PLANS_AND_PRICING.md", import.meta.url), "utf8");
  assert.match(pp, /\| Essential \| \$100\/month/); assert.match(pp, /\| Elite \| \$200\/month/);
  assert.doesNotMatch(pp, /\| Starter \| \$99/);
});
