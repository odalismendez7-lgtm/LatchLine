// Stage 7C (KI-65): retries must not duplicate messages, conversations, leads or notifications.
// Written BEFORE the fix: every test here failed against the Stage 7B server (it had no idempotency at all).
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { SqliteAdapter } from "../src/db/sqlite-adapter.js";
import { migrate } from "../src/db/migrate-node.js";
import { platformRepo, forBusiness } from "../src/db/tenant.js";
import { MemoryStore } from "../src/ratelimit/limiter.js";
import { createApp } from "../src/app.js";

const KEY_A = "sk_acme_000000001", KEY_B = "sk_bravo_00000001", OA = "https://acme-plumbing.example", OB = "https://bravo-plumbing.example";
const ID1 = "m_aaaaaaaaaaaaaaaaaaaa1", ID2 = "m_bbbbbbbbbbbbbbbbbbbb2";

async function world() {
  const db = new SqliteAdapter(":memory:"); migrate(db);
  const p = platformRepo(db);
  await p.createBusiness({ id: "acme", name: "Acme Plumbing", industry: "plumbing", siteKey: KEY_A, origins: [OA] });
  await p.createBusiness({ id: "bravo", name: "Bravo Pipes", industry: "plumbing", siteKey: KEY_B, origins: [OB] });
  await forBusiness(db, "acme").notifications.contacts.add({ channel: "email", address: "owner@acme.example", verified: true });
  const app = createApp({ db, store: new MemoryStore(), salt: "test-salt-123", clientLimit: { limit: 10000, windowMs: 60000 }, businessLimit: { limit: 10000, windowMs: 60000 } });
  const chat = async (body, key = KEY_A, origin = OA) => {
    const r = await app.fetch(new Request("http://api.local/api/chat", { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ siteKey: key, ...body }) }));
    return { status: r.status, body: await r.json() };
  };
  const count = async (t, biz = "acme") => (await db.first(`SELECT COUNT(*) n FROM ${t} WHERE business_id = ?`, [biz])).n;
  return { db, app, chat, count };
}

describe("idempotent retries", () => {
  test("the same clientMessageId sent twice (first message) makes ONE conversation and replays the same answer", async () => {
    const w = await world();
    const a = await w.chat({ message: "My kitchen sink is leaking", clientMessageId: ID1 });
    const b = await w.chat({ message: "My kitchen sink is leaking", clientMessageId: ID1 });
    assert.equal(a.status, 200); assert.equal(b.status, 200);
    assert.equal(b.body.conversationId, a.body.conversationId);
    assert.equal(b.body.reply, a.body.reply);
    assert.equal(await w.count("conversations"), 1);
    assert.equal((await w.db.first("SELECT message_count n FROM conversations")).n, 2, "one customer + one assistant message, not four");
    assert.equal(b.body.replayed, true);
  });
  test("a retry mid-conversation does not advance the conversation or repeat the question", async () => {
    const w = await world();
    const a = await w.chat({ message: "my water heater is leaking", clientMessageId: ID1 });
    const cid = a.body.conversationId;
    const b = await w.chat({ message: "Maria Lopez", conversationId: cid, clientMessageId: ID2 });
    const c = await w.chat({ message: "Maria Lopez", conversationId: cid, clientMessageId: ID2 });
    assert.equal(c.body.reply, b.body.reply);
    assert.equal((await w.db.first("SELECT message_count n FROM conversations WHERE id = ?", [cid])).n, 4);
  });
  test("an emergency retried 5 times, including concurrently, makes one lead and one notification", async () => {
    const w = await world();
    const msg = "there is gas smell and my name is Pat Doe 512-555-0123";
    const rs = await Promise.all([1, 2, 3, 4, 5].map(() => w.chat({ message: msg, clientMessageId: ID1 })));
    for (const r of rs) assert.ok([200, 409].includes(r.status), `status ${r.status}`);
    assert.equal(await w.count("conversations"), 1);
    assert.ok((await w.count("leads")) <= 1);
    assert.ok((await w.count("notifications")) <= 1);
    const again = await w.chat({ message: msg, clientMessageId: ID1 });
    assert.equal(again.status, 200); assert.equal(again.body.replayed, true);
    assert.equal(await w.count("conversations"), 1);
    assert.equal(await w.count("leads"), 1);
    assert.equal(await w.count("notifications"), 1);
  });
  test("the same id with DIFFERENT content is rejected, not replayed", async () => {
    const w = await world();
    await w.chat({ message: "my sink is leaking", clientMessageId: ID1 });
    const r = await w.chat({ message: "something else entirely", clientMessageId: ID1 });
    assert.equal(r.status, 409);
    assert.equal(r.body.reply, undefined);
  });
  test("a stale retry cannot land in a newly created conversation (same id, different conversationId)", async () => {
    const w = await world();
    const a = await w.chat({ message: "my sink is leaking", clientMessageId: ID1 });
    const r = await w.chat({ message: "my sink is leaking", clientMessageId: ID1, conversationId: "c_" + "x".repeat(20) });
    assert.equal(r.status, 409);
    assert.equal(await w.count("conversations"), 1);
    assert.ok(a.body.conversationId);
  });
  test("ids are tenant-scoped: another business using the same id is not a replay", async () => {
    const w = await world();
    const a = await w.chat({ message: "my sink is leaking", clientMessageId: ID1 });
    const b = await w.chat({ message: "my sink is leaking", clientMessageId: ID1 }, KEY_B, OB);
    assert.equal(b.status, 200); assert.notEqual(b.body.replayed, true);
    assert.notEqual(b.body.conversationId, a.body.conversationId);
    assert.equal(await w.count("conversations", "bravo"), 1);
  });
  test("malformed ids are rejected with 400 and nothing is created", async () => {
    const w = await world();
    for (const bad of ["short", "has spaces in it 1234567", "x".repeat(65), 12345678901234567, "a;b;c;d;e;f;g;h;i;j"]) {
      const r = await w.chat({ message: "my sink is leaking", clientMessageId: bad });
      assert.equal(r.status, 400, JSON.stringify(bad));
    }
    assert.equal(await w.count("conversations"), 0);
  });
  test("requests without an id still work (older widgets, plain API users)", async () => {
    const w = await world();
    const a = await w.chat({ message: "my sink is leaking" });
    assert.equal(a.status, 200);
  });
  test("a claim left 'processing' by a crashed request is reclaimed after the timeout, not stuck forever", async () => {
    const w = await world();
    const a = await w.chat({ message: "my sink is leaking", clientMessageId: ID1 });
    await w.db.run("UPDATE message_receipts SET status = 'processing', response_json = NULL, created_at = '2020-01-01T00:00:00.000Z'");
    const r = await w.chat({ message: "my sink is leaking", clientMessageId: ID1 });
    assert.equal(r.status, 200); assert.ok(a.body.conversationId);
  });
  test("a fresh 'processing' claim answers 409 retry-later and creates nothing", async () => {
    const w = await world();
    await w.chat({ message: "my sink is leaking", clientMessageId: ID1 });
    await w.db.run("UPDATE message_receipts SET status = 'processing', response_json = NULL, created_at = ?", [new Date().toISOString()]);
    const r = await w.chat({ message: "my sink is leaking", clientMessageId: ID1 });
    assert.equal(r.status, 409); assert.equal(r.body.inProgress, true);
  });
  test("old receipts are removed by the scheduled cleanup", async () => {
    const w = await world();
    await w.chat({ message: "my sink is leaking", clientMessageId: ID1 });
    await w.db.run("UPDATE message_receipts SET created_at = '2020-01-01T00:00:00.000Z'");
    await w.app.runScheduled?.();
    assert.equal(await w.count("message_receipts"), 0);
  });
});
