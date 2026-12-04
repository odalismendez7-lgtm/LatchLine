import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { SqliteAdapter } from "../src/db/sqlite-adapter.js";
import { D1Adapter } from "../src/db/d1-adapter.js";
import { migrate } from "../src/db/migrate-node.js";
import { forBusiness, platformRepo } from "../src/db/tenant.js";
import { DbError } from "../src/db/errors.js";

function fresh() {
  const db = new SqliteAdapter(":memory:");
  migrate(db);
  return db;
}
async function seed(db) {
  const p = platformRepo(db);
  await p.createBusiness({ id: "acme-plumbing", name: "Acme", industry: "plumbing", siteKey: "sk_acme_000000001", origins: ["https://acme.example"] });
  await p.createBusiness({ id: "bravo-plumbing", name: "Bravo", industry: "plumbing", siteKey: "sk_bravo_00000001", origins: ["https://bravo.example"] });
  return { A: forBusiness(db, "acme-plumbing"), B: forBusiness(db, "bravo-plumbing"), p };
}
const lead = (o = {}) => ({ name: "Jane Doe", phone: "+15125550142", email: "jane@example.com", zip: "78701", issueCategory: "leak", issueText: "kitchen leak", urgency: "can_wait", preferredContact: "phone", ...o });

describe("migrations", () => {
  test("apply once and are idempotent", async () => {
    const db = new SqliteAdapter(":memory:");
    assert.deepEqual(migrate(db), ["0001_init.sql", "0002_notifications.sql", "0003_accounts.sql", "0004_simulated_mail.sql", "0005_notification_variant.sql", "0006_chat_request_dedup.sql", "0007_chat_request_payload_hash.sql", "0008_structured_service_address.sql", "0009_stage7_entitlements.sql", "0010_chat_request_dedup_cascade.sql", "0011_chat_request_dedup_claim_token.sql", "0012_emergency_rejections.sql", "0013_usage_event_idempotency.sql", "0014_seed_plan_catalogue.sql", "0015_elite_staff_routing.sql", "0016_consent_follow_ups.sql", "0017_follow_up_sent_timestamp.sql", "0018_follow_up_delivery_leases.sql", "0019_follow_up_settings.sql", "0020_elite_follow_up_paths.sql"]);
    assert.deepEqual(migrate(db), []);
    const plans = await db.all("SELECT id, display_price_cents, active FROM plans ORDER BY display_price_cents");
    assert.deepEqual(plans, [
      { id: "essential", display_price_cents: 10000, active: 1 },
      { id: "growth", display_price_cents: 15000, active: 1 },
      { id: "elite", display_price_cents: 20000, active: 1 },
    ]);
    assert.equal((await db.first("SELECT COUNT(*) AS count FROM business_subscriptions")).count, 0, "catalogue migration must not assign or activate any business subscription");
    assert.ok(await db.first("SELECT name FROM sqlite_master WHERE type='table' AND name='follow_up_consents'"));
    assert.ok(await db.first("SELECT name FROM sqlite_master WHERE type='table' AND name='follow_up_jobs'"));
  });
});

describe("platform repo", () => {
  test("resolves a site key to its business and origins", async () => {
    const { p } = await seed(fresh());
    const b = await p.businessBySiteKey("sk_acme_000000001");
    assert.equal(b.id, "acme-plumbing");
    assert.deepEqual(b.origins, ["https://acme.example"]);
  });
  test("unknown, short, or non-string keys resolve to null", async () => {
    const { p } = await seed(fresh());
    for (const k of ["nope", "", null, undefined, 5, "x".repeat(200), "sk_acme_000000001' OR '1'='1"]) assert.equal(await p.businessBySiteKey(k), null);
  });
  test("duplicate site key is rejected by the database", async () => {
    const { p } = await seed(fresh());
    await assert.rejects(p.createBusiness({ id: "charlie", name: "C", industry: "plumbing", siteKey: "sk_acme_000000001" }), (e) => e.code === "constraint");
  });
});

describe("forBusiness", () => {
  test("requires a business id", () => {
    const db = fresh();
    for (const bad of [undefined, null, "", "a", 5]) assert.throws(() => forBusiness(db, bad), (e) => e.code === "unknown_business");
  });
  test("handle is frozen", async () => {
    const { A } = await seed(fresh());
    assert.ok(Object.isFrozen(A) && Object.isFrozen(A.leads) && Object.isFrozen(A.conversations));
    assert.throws(() => { "use strict"; A.businessId = "bravo-plumbing"; });
  });
});

describe("lead save is confirmed by readback", () => {
  test("saved lead can be read back with every normalized field", async () => {
    const { A } = await seed(fresh());
    const c = await A.conversations.create();
    const r = await A.leads.create(c.id, lead());
    assert.equal(r.saved, true);
    const row = await A.leads.get(r.id);
    assert.equal(row.phone, "+15125550142");
    assert.equal(row.zip, "78701");
    assert.equal((await A.conversations.get(c.id)).leadId, r.id);
  });
  test("a database that fails writes yields a thrown DbError, never saved:true", async () => {
    const db = fresh();
    const { A } = await seed(db);
    const c = await A.conversations.create();
    db.batch = async () => { throw new Error("D1_ERROR: database unavailable"); };
    await assert.rejects(A.leads.create(c.id, lead()), (e) => e instanceof DbError && e.code === "db_unavailable");
  });
  test("a database that silently drops the write is detected (not_persisted)", async () => {
    const db = fresh();
    const { A } = await seed(db);
    const c = await A.conversations.create();
    db.batch = async (s) => s.map(() => ({ changes: 1 })); // lies: reports success, writes nothing
    await assert.rejects(A.leads.create(c.id, lead()), (e) => e.code === "not_persisted");
  });
  test("a database that stores a different phone or email than written is detected", async () => {
    for (const col of ["phone", "email"]) {
      const db = fresh();
      const { A } = await seed(db);
      const c = await A.conversations.create();
      const real = db.batch.bind(db);
      db.batch = async (s) => { const r = await real(s); await db.run(`UPDATE leads SET ${col} = ${col === "phone" ? "'+15125559999'" : "'other@example.com'"}`); return r; };
      await assert.rejects(A.leads.create(c.id, lead()), (e) => e.code === "not_persisted", col);
    }
  });
  test("failed batch rolls back: no partial lead, event, or conversation link", async () => {
    const db = fresh();
    const { A } = await seed(db);
    const c = await A.conversations.create();
    await assert.rejects(A.leads.create(c.id, lead({ phone: "5125550142" }))); // CHECK on phone format
    assert.equal(await A.leads.count(), 0);
    assert.equal((await A.conversations.get(c.id)).leadId, null);
    assert.equal((await db.first("SELECT COUNT(*) n FROM lead_events")).n, 0);
  });
  test("one lead per conversation (UNIQUE)", async () => {
    const { A } = await seed(fresh());
    const c = await A.conversations.create();
    await A.leads.create(c.id, lead());
    await assert.rejects(A.leads.create(c.id, lead({ phone: "+15125550143", email: "x@example.com" })), (e) => e.code === "constraint");
  });
  test("CHECK constraints reject bad data the app should never send", async () => {
    const { A } = await seed(fresh());
    for (const bad of [{ zip: "123" }, { phone: "+4412345" }, { urgency: "whenever" }, { issueText: "x".repeat(501) }, { preferredContact: "carrier pigeon" }]) {
      const c = await A.conversations.create();
      await assert.rejects(A.leads.create(c.id, lead(bad)), (e) => e.code === "constraint", JSON.stringify(bad));
    }
  });
});

describe("cross-tenant isolation", () => {
  let A, B, db;
  beforeEach(async () => { db = fresh(); ({ A, B } = await seed(db)); });

  test("business B cannot read A's conversation, messages, or lead by id", async () => {
    const c = await A.conversations.create();
    await A.conversations.addMessage(c.id, { role: "customer", content: "secret" });
    const l = await A.leads.create(c.id, lead());
    assert.equal(await B.conversations.get(c.id), null);
    assert.deepEqual(await B.conversations.messages(c.id), []);
    assert.equal(await B.leads.get(l.id), null);
  });
  test("B's lead list and count never include A's leads", async () => {
    const c = await A.conversations.create();
    await A.leads.create(c.id, lead());
    assert.equal(await B.leads.count(), 0);
    assert.deepEqual(await B.leads.list(), []);
    assert.equal(await A.leads.count(), 1);
  });
  test("duplicate detection does not cross tenants", async () => {
    const c = await A.conversations.create();
    await A.leads.create(c.id, lead());
    assert.equal(await B.leads.findDuplicate({ phone: "+15125550142" }), null);
    assert.equal(await B.leads.findDuplicate({ email: "jane@example.com" }), null);
    assert.ok(await A.leads.findDuplicate({ phone: "+15125550142" }));
  });
  test("B cannot write into A's conversation (update, message, lead)", async () => {
    const c = await A.conversations.create();
    await assert.rejects(B.conversations.save(c.id, { state: { hacked: 1 }, status: "open", urgent: false }), (e) => e.code === "not_found");
    await assert.rejects(B.conversations.addMessage(c.id, { role: "customer", content: "x" }), (e) => e.code === "constraint");
    await assert.rejects(B.leads.create(c.id, lead()), (e) => e.code === "constraint");
    assert.equal((await A.conversations.get(c.id)).messageCount, 0);
    assert.equal(await A.leads.count(), 0);
  });
  test("B cannot merge a duplicate into A's lead", async () => {
    const ca = await A.conversations.create();
    const l = await A.leads.create(ca.id, lead());
    const cb = await B.conversations.create();
    // Blocked by the composite foreign key on lead_events (second layer), and the
    // whole batch rolls back, so nothing changes in either tenant.
    await assert.rejects(B.leads.mergeDuplicate(l.id, cb.id), (e) => e.code === "constraint" || e.code === "not_found");
    assert.equal((await A.leads.get(l.id)).duplicate_count, 0);
    assert.equal((await db.first("SELECT COUNT(*) n FROM lead_events WHERE type='merged_duplicate'")).n, 0);
  });
  test("knowledge bases are per business", async () => {
    await A.knowledge.set({ hours: "9-5" });
    assert.equal(await B.knowledge.get(), null);
    assert.deepEqual((await A.knowledge.get()).document, { hours: "9-5" });
    await A.knowledge.set({ hours: "10-6" });
    assert.equal((await A.knowledge.get()).version, 2);
  });
  test("database composite foreign keys reject cross-tenant rows even with raw SQL", async () => {
    const c = await A.conversations.create();
    await assert.rejects(db.run("INSERT INTO messages (id,business_id,conversation_id,role,content,created_at) VALUES ('m','bravo-plumbing',?,'customer','x','t')", [c.id]), /FOREIGN KEY/);
    await assert.rejects(db.run("INSERT INTO leads (id,business_id,conversation_id,created_at,updated_at) VALUES ('l','bravo-plumbing',?,'t','t')", [c.id]), /FOREIGN KEY/);
  });
  test("deleting a business removes its data and no other business's", async () => {
    const ca = await A.conversations.create(); await A.leads.create(ca.id, lead());
    const cb = await B.conversations.create(); await B.leads.create(cb.id, lead({ phone: "+15125550199", email: "b@example.com" }));
    await db.run("DELETE FROM businesses WHERE id = 'acme-plumbing'");
    assert.equal(await A.leads.count(), 0);
    assert.equal(await B.leads.count(), 1);
  });
});

describe("every tenant statement is scoped (SQL spy)", () => {
  test("each SQL statement issued through a tenant handle binds the business id", async () => {
    const db = fresh();
    const { A } = await seed(db);
    const seen = [];
    for (const m of ["all", "first", "run"]) { const o = db[m].bind(db); db[m] = (sql, p = []) => { seen.push({ sql, p }); return o(sql, p); }; }
    const ob = db.batch.bind(db);
    db.batch = (s) => { s.forEach((x) => seen.push({ sql: x.sql, p: x.params ?? [] })); return ob(s); };

    const c = await A.conversations.create();
    await A.conversations.get(c.id);
    await A.conversations.addMessage(c.id, { role: "customer", content: "hi" });
    await A.conversations.messages(c.id);
    await A.conversations.save(c.id, { state: {}, status: "open", urgent: false });
    await A.leads.findDuplicate({ phone: "+15125550142" });
    const l = await A.leads.create(c.id, lead());
    await A.leads.get(l.id); await A.leads.list(); await A.leads.count();
    await A.knowledge.set({ a: 1 }); await A.knowledge.get();

    assert.ok(seen.length > 15);
    for (const s of seen) {
      assert.ok(s.p.includes("acme-plumbing"), `statement missing business id binding: ${s.sql.slice(0, 80)}`);
      assert.ok(!/\$\{|'acme/.test(s.sql), "business id must be bound, never interpolated");
    }
  });
  test("hostile ids are bound as data and cannot alter the query", async () => {
    const { A } = await seed(fresh());
    const evil = "x' OR '1'='1";
    assert.equal(await A.conversations.get(evil), null);
    assert.equal(await A.leads.get(evil), null);
    assert.deepEqual(await A.conversations.messages(evil), []);
  });
});

describe("tenant entitlements and usage", () => {
  test("unknown features default deny and plan values resolve only for the assigned tenant", async () => {
    const db = fresh(); const { A, B } = await seed(db);
    assert.deepEqual(await A.entitlements.resolve("chat.enabled"), { allowed: false, value: null, source: "default_deny" });
    await db.run("INSERT INTO plans (id,name,created_at) VALUES ('basic','Basic','2026-01-01')");
    await db.run("INSERT INTO plan_entitlements (plan_id,feature_key,value_json) VALUES ('basic','chat.enabled','true')");
    await db.run("INSERT INTO business_subscriptions (business_id,plan_id,status,updated_at) VALUES ('acme-plumbing','basic','active','2026-01-01')");
    assert.deepEqual(await A.entitlements.resolve("chat.enabled"), { allowed: true, value: true, source: "plan" });
    assert.deepEqual(await B.entitlements.resolve("chat.enabled"), { allowed: false, value: null, source: "default_deny" });
    assert.equal((await A.entitlements.resolve("unknown.feature")).allowed, false);
  });
  test("business overrides cannot resurrect cancelled subscriptions and only customize active entitlements", async () => {
    const db = fresh(); const { A } = await seed(db);
    await db.run("INSERT INTO plans (id,name,created_at) VALUES ('basic','Basic','2026-01-01')");
    await db.run("INSERT INTO plan_entitlements (plan_id,feature_key,value_json) VALUES ('basic','reports.export','true')");
    await db.run("INSERT INTO business_subscriptions (business_id,plan_id,status,updated_at) VALUES ('acme-plumbing','basic','cancelled','2026-01-01')");
    await db.run("INSERT INTO business_entitlement_overrides (business_id,feature_key,value_json,updated_at) VALUES ('acme-plumbing','reports.export','true','2026-01-02')");
    assert.equal((await A.entitlements.resolve("reports.export")).allowed, false, "override must not bypass cancelled subscription");
    await db.run("UPDATE business_subscriptions SET status = 'active' WHERE business_id = 'acme-plumbing'");
    assert.equal((await A.entitlements.resolve("reports.export")).allowed, true, "active subscription may use its business override");
  });
  test("tier capability values and language arrays resolve as enabled values", async () => {
    const db = fresh(); const { A } = await seed(db);
    // Migration 0014 seeds the canonical Growth plan; reuse it.
    await db.run("UPDATE plan_entitlements SET value_json = '[\"en\",\"es\"]' WHERE plan_id = 'growth' AND feature_key = 'languages'");
    await db.run("UPDATE plan_entitlements SET value_json = '\"expanded\"' WHERE plan_id = 'growth' AND feature_key = 'analytics'");
    await db.run("INSERT INTO plan_entitlements (plan_id,feature_key,value_json) VALUES ('growth','disabled_feature','false')");
    await db.run("INSERT INTO plan_entitlements (plan_id,feature_key,value_json) VALUES ('growth','empty_languages','[]')");
    await db.run("INSERT INTO business_subscriptions (business_id,plan_id,status,updated_at) VALUES ('acme-plumbing','growth','active','2026-01-01')");
    assert.deepEqual(await A.entitlements.resolve("languages"), { allowed: true, value: ["en", "es"], source: "plan" });
    assert.deepEqual(await A.entitlements.resolve("analytics"), { allowed: true, value: "expanded", source: "plan" });
    assert.equal((await A.entitlements.resolve("disabled_feature")).allowed, false);
    assert.equal((await A.entitlements.resolve("empty_languages")).allowed, false);
  });
  test("migrated Essential, Growth, and Elite tiers resolve their own feature bundles", async () => {
    const db = fresh(); const { A, B } = await seed(db);
    await db.run("INSERT INTO business_subscriptions (business_id,plan_id,status,updated_at) VALUES ('acme-plumbing','essential','active','2026-12-03')");
    await db.run("INSERT INTO business_subscriptions (business_id,plan_id,status,updated_at) VALUES ('bravo-plumbing','growth','active','2026-12-03')");
    assert.deepEqual(await A.entitlements.resolve("languages"), { allowed: true, value: ["en"], source: "plan" });
    assert.deepEqual(await A.entitlements.resolve("staff_routing"), { allowed: true, value: "single", source: "plan" });
    assert.deepEqual(await B.entitlements.resolve("languages"), { allowed: true, value: ["en", "es"], source: "plan" });
    assert.deepEqual(await B.entitlements.resolve("staff_routing"), { allowed: true, value: "multiple", source: "plan" });
    assert.equal((await A.entitlements.resolve("emergency_safety")).allowed, true);
    assert.equal((await B.entitlements.resolve("emergency_handoff")).allowed, true);
    assert.equal((await A.entitlements.resolve("languages")).value.includes("es"), false, "one tenant's tier must not change another's language entitlement");
    await db.run("UPDATE business_subscriptions SET plan_id = 'elite' WHERE business_id = 'bravo-plumbing'");
    assert.deepEqual(await B.entitlements.resolve("staff_routing"), { allowed: true, value: "advanced", source: "plan" });
    assert.deepEqual(await B.entitlements.resolve("follow_up"), { allowed: true, value: "advanced", source: "plan" });
  });
  test("usage increments atomically and idempotently by tenant and period; invalid input is rejected", async () => {
    const { A, B } = await seed(fresh());
    const ids = Array.from({ length: 10 }, (_, i) => `event_${String(i).padStart(12, "0")}`);
    const results = await Promise.all(ids.map((id) => A.entitlements.recordUsage("messages", "2026-11-01", 1, id)));
    assert.equal(results.at(-1).count, 10);
    assert.equal(await A.entitlements.usage("messages", "2026-11-01"), 10);
    assert.equal(await B.entitlements.usage("messages", "2026-11-01"), 0);
    assert.equal(await A.entitlements.usage("messages", "2026-12-01"), 0);
    const replay = await A.entitlements.recordUsage("messages", "2026-11-01", 1, ids[0]);
    assert.equal(replay.duplicate, true);
    assert.equal(replay.count, 10, "replaying one event must not increment twice");
    await assert.rejects(A.entitlements.recordUsage("different_metric", "2026-11-01", 1, ids[0]), (e) => e.code === "idempotency_conflict");
    await assert.rejects(A.entitlements.recordUsage("../messages", "2026-11-01", 1, "event_invalidmetric0001"), (e) => e.code === "invalid_data");
    await assert.rejects(A.entitlements.recordUsage("messages", "not-a-date", 1, "event_invalidperiod0001"), (e) => e.code === "invalid_data");
    await assert.rejects(A.entitlements.usage("messages", "2026-99-99"), (e) => e.code === "invalid_data");
  });
});

describe("tenant analytics", () => {
  test("returns only this tenant's real lead counts and owner-entered outcomes", async () => {
    const db = fresh(); const { A, B } = await seed(db);
    const ca = await A.conversations.create();
    const first = await A.leads.create(ca.id, lead({ issueCategory: "leak" }));
    const cb = await A.conversations.create();
    const second = await A.leads.create(cb.id, lead({ phone: "+15125550143", email: "b@example.com", issueCategory: "drain" }));
    const other = await B.conversations.create();
    const otherLead = await B.leads.create(other.id, lead({ phone: "+15125550199", email: "other@example.com" }));
    // Keep the second tenant's lead inside the same requested date range so this
    // verifies tenant isolation rather than filtering by the fixture's default date.
    await db.run("UPDATE leads SET created_at = '2026-11-12T12:00:00.000Z' WHERE id = ?", [otherLead.id]);
    await db.run("UPDATE leads SET created_at = '2026-11-10T12:00:00.000Z', status = 'won' WHERE id = ?", [first.id]);
    await db.run("UPDATE leads SET created_at = '2026-11-11T12:00:00.000Z', status = 'new' WHERE id = ?", [second.id]);
    const result = await A.dashboard.analytics({ from: "2026-11-01", to: "2026-11-30" });
    assert.equal(result.sampleSize, 2);
    assert.deepEqual(result.outcomes, { won: 1, lost: 0, sampleSize: 1, staffRouting: [], followUps: [] });
    assert.deepEqual(result.daily, [{ date: "2026-11-10", leads: 1 }, { date: "2026-11-11", leads: 1 }]);
    assert.deepEqual(result.categories.map((x) => x.category), ["drain", "leak"]);
    const otherAnalytics = await B.dashboard.analytics({ from: "2026-11-01", to: "2026-11-30" });
    assert.equal(otherAnalytics.sampleSize, 1);
    assert.deepEqual(otherAnalytics.outcomes.staffRouting, []);
    assert.deepEqual(otherAnalytics.outcomes.followUps, []);
    assert.match(result.methodology, /no revenue or job value is inferred/i);
  });
  test("rejects impossible, reversed, and oversized date ranges", async () => {
    const { A } = await seed(fresh());
    for (const range of [
      { from: "2026-02-30", to: "2026-03-01" },
      { from: "2026-11-02", to: "2026-11-01" },
      { from: "2025-01-01", to: "2026-01-02" },
      { from: "2026-01-01", to: "2026-01-02T00:00:00Z" },
    ]) await assert.rejects(A.dashboard.analytics(range), (e) => e.code === "invalid_data");
  });
});

describe("Stage 6 retention deletion atomicity", () => {
  test("does not delete conversations without a reliable customer activity timestamp", async () => {
    const db = fresh();
    const { A } = await seed(db);
    const conv = await A.conversations.create();
    await db.run("UPDATE conversations SET created_at = ? WHERE id = ?", ["2020-01-01T00:00:00.000Z", conv.id]);
    const result = await A.dashboard.expireCustomerData("system_retention", "2025-01-01T00:00:00.000Z");
    assert.equal(result.deleted, 0);
    assert.ok(await db.first("SELECT id FROM conversations WHERE id = ?", [conv.id]));
  });
  test("conversation deletion and audit entry are one batch", async () => {
    const db = fresh();
    const { A } = await seed(db);
    const conv = await A.conversations.create();
    await db.run("UPDATE conversations SET created_at = ? WHERE id = ?", ["2024-01-01T00:00:00.000Z", conv.id]);
    await db.run("INSERT INTO messages (id,business_id,conversation_id,role,content,created_at) VALUES (?,?,?,?,?,?)", ["retention-customer-msg", "acme-plumbing", conv.id, "customer", "hello", "2024-01-01T00:00:00.000Z"]);
    const originalBatch = db.batch.bind(db);
    db.batch = async () => { throw new Error("injected failure"); };
    await assert.rejects(A.dashboard.expireCustomerData("system_retention", "2025-01-01T00:00:00.000Z"), /injected failure/);
    assert.ok(await db.first("SELECT id FROM conversations WHERE id = ?", [conv.id]));
    assert.equal((await db.first("SELECT COUNT(*) n FROM audit_log WHERE action='retention_expired'")).n, 0);
    db.batch = originalBatch;
    const result = await A.dashboard.expireCustomerData("system_retention", "2025-01-01T00:00:00.000Z");
    assert.equal(result.deleted, 1);
    assert.equal(await db.first("SELECT id FROM conversations WHERE id = ?", [conv.id]), null);
    assert.equal((await db.first("SELECT COUNT(*) n FROM audit_log WHERE action='retention_expired'")).n, 1);
  });
});

describe("audit log", () => {
  test("records events without customer values and cannot be edited or deleted", async () => {
    const db = fresh();
    const { A } = await seed(db);
    const c = await A.conversations.create();
    await A.leads.create(c.id, lead());
    const rows = await db.all("SELECT * FROM audit_log WHERE business_id = 'acme-plumbing'");
    assert.ok(rows.some((r) => r.action === "lead_created"));
    const blob = JSON.stringify(rows);
    for (const secret of ["+15125550142", "jane@example.com", "Jane Doe", "78701"]) assert.ok(!blob.includes(secret), `audit log leaked ${secret}`);
    await assert.rejects(db.run("UPDATE audit_log SET action = 'x'"), /append-only/);
    await assert.rejects(db.run("DELETE FROM audit_log"), /append-only/);
  });
  test("audit rows survive business deletion", async () => {
    const db = fresh();
    await seed(db);
    await db.run("DELETE FROM businesses WHERE id = 'acme-plumbing'");
    assert.ok((await db.first("SELECT COUNT(*) n FROM audit_log WHERE business_id = 'acme-plumbing'")).n >= 1);
  });
});

describe("duplicate lookup", () => {
  test("matches by phone or email, respects the time window", async () => {
    const db = fresh();
    const { A } = await seed(db);
    const c = await A.conversations.create();
    const l = await A.leads.create(c.id, lead());
    assert.equal((await A.leads.findDuplicate({ phone: "+15125550142" })).id, l.id);
    assert.equal((await A.leads.findDuplicate({ email: "jane@example.com" })).id, l.id);
    assert.equal(await A.leads.findDuplicate({ phone: "+15125550999" }), null);
    assert.equal(await A.leads.findDuplicate({}), null);
    await db.run("UPDATE leads SET created_at = '2020-01-01T00:00:00.000Z'");
    assert.equal(await A.leads.findDuplicate({ phone: "+15125550142" }), null);
  });
  test("mergeDuplicate increments the counter and logs an event", async () => {
    const db = fresh();
    const { A } = await seed(db);
    const c = await A.conversations.create();
    const l = await A.leads.create(c.id, lead());
    const c2 = await A.conversations.create();
    await A.leads.mergeDuplicate(l.id, c2.id);
    assert.equal((await A.leads.get(l.id)).duplicate_count, 1);
    assert.equal((await db.first("SELECT COUNT(*) n FROM lead_events WHERE type='merged_duplicate'")).n, 1);
  });
});

describe("D1 adapter (against a fake D1 built on SQLite; real D1 untested)", () => {
  function fakeD1(sqlite) {
    const stmt = (sql) => ({
      sql, params: [],
      bind(...p) { this.params = p; return this; },
      async all() { return { results: await sqlite.all(this.sql, this.params) }; },
      async first() { return sqlite.first(this.sql, this.params); },
      async run() { return { meta: await sqlite.run(this.sql, this.params) }; },
    });
    return {
      prepare: stmt,
      async batch(stmts) { const r = await sqlite.batch(stmts.map((s) => ({ sql: s.sql, params: s.params }))); return r.map((m) => ({ meta: m })); },
    };
  }
  test("repositories behave the same through the D1 adapter", async () => {
    const sqlite = fresh();
    const d1 = new D1Adapter(fakeD1(sqlite));
    const { A } = await seed(d1);
    const c = await A.conversations.create();
    const r = await A.leads.create(c.id, lead());
    assert.equal(r.saved, true);
    assert.equal((await A.leads.get(r.id)).zip, "78701");
  });
  test("rejects a non-D1 binding", () => {
    for (const bad of [null, {}, "x"]) assert.throws(() => new D1Adapter(bad), TypeError);
  });
});
