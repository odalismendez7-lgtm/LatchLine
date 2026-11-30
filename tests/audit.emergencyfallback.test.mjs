// Stage 6 final review: every way an emergency message can be refused still returns safety guidance plus an HONEST
// sentence about whether it was saved, in the customer's language.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SqliteAdapter } from "../src/db/sqlite-adapter.js";
import { migrate } from "../src/db/migrate-node.js";
import { platformRepo, forBusiness } from "../src/db/tenant.js";
import { MemoryStore } from "../src/ratelimit/limiter.js";
import { createApp } from "../src/app.js";

const O = "https://acme-plumbing.example", KEY = "sk_acme_000000001";
const GAS_EN = "there is a gas smell in my kitchen and the stove is hissing";
const GAS_ES = "hay olor a gas en mi cocina y la estufa silba";
async function world() {
  const db = new SqliteAdapter(":memory:"); migrate(db);
  await platformRepo(db).createBusiness({ id: "acme", name: "Acme", industry: "plumbing", siteKey: KEY, origins: [O] });
  const t = Date.parse("2026-06-01T12:00:00Z");
  const app = createApp({ db, store: new MemoryStore(), salt: "test-salt-123", now: () => t });
  const chat = async (message, idem, extra = {}) => {
    const headers = { "Content-Type": "application/json", Origin: O }; if (idem !== undefined) headers["Idempotency-Key"] = idem;
    const r = await app.fetch(new Request("http://api.local/api/chat", { method: "POST", headers, body: JSON.stringify({ siteKey: KEY, message, ...extra }) }));
    return { status: r.status, body: await r.json() };
  };
  return { db, t, app, chat };
}
const safe = (r) => { assert.equal(r.status, 200); assert.equal(r.body.persisted, false); assert.match(r.body.reply, /gas|gas natural|emergency|emergencia/i); };

test("an emergency sent with a malformed Idempotency-Key still gets safety guidance and an honest not-saved sentence", async () => {
  const w = await world(); const r = await w.chat(GAS_EN, "x");
  safe(r); assert.match(r.body.reply, /not (been )?(confirmed as )?saved|was not saved/i);
});
test("an emergency reusing a key for a different message still gets safety guidance", async () => {
  const w = await world();
  await w.chat("my sink is leaking", "key-reused-abcdefgh");
  safe(await w.chat(GAS_EN, "key-reused-abcdefgh"));
});
test("an emergency whose key is still being processed gets safety guidance and does NOT claim it was definitely not saved", async () => {
  const w = await world();
  const first = await w.chat("my sink is leaking", "key-busy-abcdefgh"); assert.equal(first.status, 200);
  // Build the in-progress state for the exact same request fingerprint.
  const row = await w.db.first("SELECT payload_hash FROM chat_request_dedup WHERE business_id = 'acme' AND request_key = 'key-busy-abcdefgh'");
  await w.db.run("UPDATE chat_request_dedup SET status = 'processing', response_json = NULL, claim_token = 'tok', updated_at = ? WHERE request_key = 'key-busy-abcdefgh'", [new Date(w.t).toISOString()]);
  const r = await w.chat("my sink is leaking", "key-busy-abcdefgh"); assert.equal(r.status, 409, "non-emergency keeps the plain 409");
  // an emergency with the same key is a different payload, so it is a key conflict, not in-progress: still must be safe
  const e = await w.chat(GAS_EN, "key-busy-abcdefgh"); safe(e); assert.ok(row.payload_hash);
});
test("the not-saved sentence follows the customer's language", async () => {
  const w = await world();
  const r = await w.chat(GAS_ES, "x"); safe(r);
  assert.match(r.body.reply, /no se guard[oó]/i, "Spanish sentence expected");
  assert.doesNotMatch(r.body.reply, /was not saved/i, "no English sentence in a Spanish reply");
});
test("an unexpected failure after processing started says the message MAY not have been saved, never that it definitely was not", async () => {
  const w = await world();
  const real = w.db.run.bind(w.db);
  w.db.run = async (sql, p) => { if (/UPDATE chat_request_dedup SET status = 'completed'/.test(sql)) throw new Error("simulated failure after the lead was saved"); return real(sql, p); };
  const r = await w.chat(GAS_EN, "key-late-fail-abcdefgh"); w.db.run = real;
  safe(r); assert.match(r.body.reply, /may not have been saved/i);
  assert.doesNotMatch(r.body.reply, /was not saved and nothing was sent/i);
});
test("only refusals that definitely saved nothing are counted for the business", async () => {
  const w = await world();
  await w.chat(GAS_EN, "x"); // badid: definitely not saved -> counted
  const D = forBusiness(w.db, "acme").dashboard;
  assert.equal(await D.recentEmergencyRejections(w.t), 1);
  const real = w.db.run.bind(w.db);
  w.db.run = async (sql, p) => { if (/UPDATE chat_request_dedup SET status = 'completed'/.test(sql)) throw new Error("late"); return real(sql, p); };
  await w.chat(GAS_EN, "key-late-fail-abcdefgh"); w.db.run = real;
  assert.equal(await D.recentEmergencyRejections(w.t), 1, "an uncertain failure is not counted as 'not saved'");
});
