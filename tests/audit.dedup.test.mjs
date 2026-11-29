// Independent Stage 6 audit: the chat idempotency ledger (migrations 0006/0007) against deletion, retention and failure recovery.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { SqliteAdapter } from "../src/db/sqlite-adapter.js";
import { migrate } from "../src/db/migrate-node.js";
import { platformRepo, forBusiness } from "../src/db/tenant.js";
import { MemoryStore } from "../src/ratelimit/limiter.js";
import { createApp } from "../src/app.js";

const KEY = "sk_acme_000000001", O = "https://acme-plumbing.example";
async function world(opts = {}) {
  const db = new SqliteAdapter(":memory:"); migrate(db);
  await platformRepo(db).createBusiness({ id: "acme", name: "Acme", industry: "plumbing", siteKey: KEY, origins: [O] });
  let t = Date.parse("2026-06-01T12:00:00Z");
  const app = createApp({ db, store: new MemoryStore(), salt: "test-salt-123", now: () => t, ...opts });
  const chat = async (body, idem) => {
    const r = await app.fetch(new Request("http://api.local/api/chat", { method: "POST", headers: { "Content-Type": "application/json", Origin: O, ...(idem ? { "Idempotency-Key": idem } : {}) }, body: JSON.stringify({ siteKey: KEY, ...body }) }));
    return { status: r.status, body: await r.json() };
  };
  return { db, app, chat, T: forBusiness(db, "acme"), advance: (ms) => { t += ms; } };
}
const COMPLETE = ["my sink is leaking", "Dana Cruz", "512-555-0147", "78701", "later is fine"];

describe("audit: idempotency ledger vs deletion and retention", () => {
  test("deleting a lead whose conversation has a ledger row must work", async () => {
    const w = await world();
    let cid = null, i = 0;
    for (const m of COMPLETE) { const r = await w.chat({ message: m, conversationId: cid }, `key-${++i}-abcdefgh`); cid = r.body.conversationId; }
    const lead = (await w.T.leads.list())[0];
    assert.ok(lead, "lead exists");
    await assert.doesNotReject(() => w.T.dashboard.deleteLead("usr_test", lead.id), "deleteLead must not fail because of chat_request_dedup");
    assert.equal((await w.db.first("SELECT COUNT(*) n FROM chat_request_dedup")).n, 0, "no stored customer reply survives deletion");
  });
  test("12-month retention sweep removes conversations that have ledger rows", async () => {
    const w = await world();
    const r = await w.chat({ message: "my sink is leaking" }, "key-1-abcdefgh");
    assert.ok(r.body.conversationId);
    w.advance(400 * 86400000);
    const out = await w.T.dashboard.expireCustomerData("system", new Date(Date.now() + 86400000).toISOString());
    assert.equal(out.deleted, 1);
    assert.equal((await w.db.first("SELECT COUNT(*) n FROM chat_request_dedup")).n, 0);
  });
  test("a request that fails after the key was claimed does not block the customer's retry forever", async () => {
    const w = await world();
    // make the engine fail for the first attempt only
    // the database hiccups exactly when the completed reply is being recorded in the ledger
    const real = w.db.run.bind(w.db); let fail = true;
    w.db.run = async (...a) => { if (fail && /UPDATE chat_request_dedup/i.test(a[0])) { fail = false; throw new Error("simulated outage"); } return real(...a); };
    const a = await w.chat({ message: "my sink is leaking" }, "key-retry-abcdefgh");
    const b = await w.chat({ message: "my sink is leaking" }, "key-retry-abcdefgh");
    assert.notEqual(b.status, 409, `first=${a.status} retry=${b.status} ${JSON.stringify(b.body).slice(0, 120)}`);
  });
  test("ledger rows are purged by the scheduled job (no indefinite storage of replies)", async () => {
    const w = await world();
    await w.chat({ message: "my sink is leaking" }, "key-1-abcdefgh");
    w.advance(3 * 86400000);
    await w.app.runScheduled();
    assert.equal((await w.db.first("SELECT COUNT(*) n FROM chat_request_dedup")).n, 0);
  });
  test("the privacy export includes everything stored about a conversation, including ledger replies, or the ledger does not store replies", async () => {
    const w = await world();
    await w.chat({ message: "my sink is leaking" }, "key-1-abcdefgh");
    const row = await w.db.first("SELECT response_json FROM chat_request_dedup");
    const bundle = await w.T.dashboard.exportPrivacyBundle();
    assert.ok(!row?.response_json || JSON.stringify(bundle).includes("dedup") || Object.keys(bundle).some((k) => /dedup|receipt|idempot/i.test(k)), "stored replies are not covered by export");
  });
});
