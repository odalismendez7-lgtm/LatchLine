// KI-59: a refused emergency message leaves a count (and nothing else) so the business knows to check its phone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SqliteAdapter } from "../src/db/sqlite-adapter.js";
import { migrate } from "../src/db/migrate-node.js";
import { platformRepo, forBusiness } from "../src/db/tenant.js";
import { MemoryStore } from "../src/ratelimit/limiter.js";
import { createApp } from "../src/app.js";

const O1 = "https://acme-plumbing.example", O2 = "https://bravo.example";
async function world() {
  const db = new SqliteAdapter(":memory:"); migrate(db);
  const p = platformRepo(db);
  await p.createBusiness({ id: "acme", name: "Acme", industry: "plumbing", siteKey: "sk_acme_000000001", origins: [O1] });
  await p.createBusiness({ id: "bravo", name: "Bravo", industry: "plumbing", siteKey: "sk_bravo_00000001", origins: [O2] });
  const t = Date.parse("2026-06-01T12:30:00Z");
  const app = createApp({ db, store: new MemoryStore(), salt: "test-salt-123", now: () => t, businessLimit: { limit: 1, windowMs: 600000 } });
  const chat = async (siteKey, origin, message, ip = "9.9.9.9") => {
    const r = await app.fetch(new Request("http://api.local/api/chat", { method: "POST", headers: { "Content-Type": "application/json", Origin: origin, "CF-Connecting-IP": ip }, body: JSON.stringify({ siteKey, message }) }));
    return { status: r.status, body: await r.json() };
  };
  return { db, t, chat };
}

test("an emergency refused by the busy-chat limit is counted for that business only, with no text stored", async () => {
  const w = await world();
  await w.chat("sk_acme_000000001", O1, "hello, do you do water heaters?");            // uses the one allowed request
  const r = await w.chat("sk_acme_000000001", O1, "I smell gas in my kitchen and the stove is hissing");
  assert.equal(r.status, 200); assert.equal(r.body.persisted, false);
  assert.match(r.body.reply, /not saved/i, "the customer is told honestly");
  const A = forBusiness(w.db, "acme").dashboard, B = forBusiness(w.db, "bravo").dashboard;
  assert.equal(await A.recentEmergencyRejections(w.t), 1);
  assert.equal(await B.recentEmergencyRejections(w.t), 0, "another business sees nothing");
  const rows = await w.db.all("SELECT * FROM emergency_rejections");
  assert.deepEqual(Object.keys(rows[0]).sort(), ["business_id", "hour", "n"]);
  assert.equal(await w.db.first("SELECT COUNT(*) n FROM leads").then((x) => x.n), 0, "nothing was saved as a lead");
});

test("a non-emergency refusal is not counted, and a wrong origin cannot inflate another business's counter", async () => {
  const w = await world();
  await w.chat("sk_acme_000000001", O1, "hi");
  await w.chat("sk_acme_000000001", O1, "do you work weekends?");
  await w.chat("sk_acme_000000001", O2, "I smell gas in my kitchen and the stove is hissing"); // bravo's origin on acme's key
  assert.equal(await forBusiness(w.db, "acme").dashboard.recentEmergencyRejections(w.t), 0);
});

test("old counter rows are purged by the scheduled cleanup and the overview exposes the 24h count", async () => {
  const w = await world();
  const D = forBusiness(w.db, "acme").dashboard;
  await D.recordEmergencyRejection(w.t); await D.recordEmergencyRejection(w.t);
  assert.equal(await D.recentEmergencyRejections(w.t), 2);
  assert.equal(await D.recentEmergencyRejections(w.t + 25 * 3600000), 0, "outside the 24h window");
  await D.purgeRequestLedger(new Date(w.t + 8 * 24 * 3600000).toISOString());
  assert.equal(await w.db.first("SELECT COUNT(*) n FROM emergency_rejections").then((x) => x.n), 0);
});

test("a flood of refused emergency messages costs at most one counter write per 2 seconds and every customer still gets safety guidance", async () => {
  const w = await world();
  await w.chat("sk_acme_000000001", O1, "hi"); // consume the single allowed request
  const results = [];
  for (let i = 0; i < 12; i++) results.push(await w.chat("sk_acme_000000001", O1, "I smell gas in my kitchen and the stove is hissing"));
  for (const r of results) { assert.equal(r.status, 200); assert.equal(r.body.persisted, false); assert.match(r.body.reply, /gas/i); }
  assert.equal(await forBusiness(w.db, "acme").dashboard.recentEmergencyRejections(w.t), 1, "throttled to one count (lower bound), not twelve");
});
