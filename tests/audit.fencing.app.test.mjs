// Stage 6 final audit: ownership fencing exercised through the real HTTP handler (not by re-typing the SQL),
// plus parallel same-key requests. The gate holds one request mid-processing, like a very slow or hung Worker.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { SqliteAdapter } from "../src/db/sqlite-adapter.js";
import { migrate } from "../src/db/migrate-node.js";
import { platformRepo } from "../src/db/tenant.js";
import { MemoryStore } from "../src/ratelimit/limiter.js";
import { createApp } from "../src/app.js";

const KEY = "sk_acme_000000001", O = "https://acme-plumbing.example";

async function world() {
  const inner = new SqliteAdapter(":memory:"); migrate(inner);
  await platformRepo(inner).createBusiness({ id: "acme", name: "Acme", industry: "plumbing", siteKey: KEY, origins: [O] });
  const gate = { armed: false, reached: null, release: null, hits: 0 };
  // Delegates every call; when armed, the first INSERT INTO conversations waits until released.
  const db = {
    run: async (sql, params) => {
      if (gate.armed && /INSERT INTO conversations/.test(sql)) {
        gate.armed = false; gate.hits++;
        gate.reached?.(); await new Promise((r) => { gate.release = r; });
      }
      return inner.run(sql, params);
    },
    first: (s, p) => inner.first(s, p), all: (s, p) => inner.all(s, p), batch: (s) => inner.batch(s),
  };
  let t = Date.parse("2026-06-01T12:00:00Z");
  const app = createApp({ db, store: new MemoryStore(), salt: "test-salt-123", now: () => t });
  const chat = async (body, idem) => {
    const r = await app.fetch(new Request("http://api.local/api/chat", { method: "POST", headers: { "Content-Type": "application/json", Origin: O, "Idempotency-Key": idem }, body: JSON.stringify({ siteKey: KEY, ...body }) }));
    return { status: r.status, body: await r.json() };
  };
  return { inner, gate, chat, advance: (ms) => { t += ms; } };
}
const count = (w, table) => w.inner.first(`SELECT COUNT(*) n FROM ${table} WHERE business_id = 'acme'`).then((r) => r.n);

describe("idempotency fencing through the real handler", () => {
  test("a slow original request that finishes after a takeover cannot overwrite or release the new owner's claim", async () => {
    const w = await world();
    const key = "key-slow-owner-abcdefgh";
    w.gate.armed = true;
    const reached = new Promise((r) => { w.gate.reached = r; });
    const slow = w.chat({ message: "my kitchen sink is leaking" }, key); // request A: claims the key, then hangs
    await reached;
    const mid = await w.inner.first("SELECT status, claim_token FROM chat_request_dedup WHERE business_id = 'acme' AND request_key = ?", [key]);
    assert.equal(mid.status, "processing");
    const tokenA = mid.claim_token; assert.ok(tokenA);

    const early = await w.chat({ message: "my kitchen sink is leaking" }, key); // too soon: A still owns it
    assert.equal(early.status, 409, "a live claim is not taken over");

    w.advance(3 * 60 * 1000);
    const takeover = await w.chat({ message: "my kitchen sink is leaking" }, key); // request B takes over and finishes
    assert.equal(takeover.status, 200);
    const done = await w.inner.first("SELECT status, claim_token, response_json FROM chat_request_dedup WHERE business_id = 'acme' AND request_key = ?", [key]);
    assert.equal(done.status, "completed"); assert.equal(done.claim_token, null);
    const stored = done.response_json;

    w.gate.release(); const late = await slow; // request A wakes up and finishes
    assert.equal(late.status, 200, "the customer still gets an answer");
    const after = await w.inner.first("SELECT status, claim_token, response_json FROM chat_request_dedup WHERE business_id = 'acme' AND request_key = ?", [key]);
    assert.equal(after.status, "completed");
    assert.equal(after.response_json, stored, "the late request did not overwrite the stored reply");
    assert.equal(await count(w, "chat_request_dedup"), 1);

    const replay = await w.chat({ message: "my kitchen sink is leaking" }, key);
    assert.equal(replay.status, 200);
    assert.equal(replay.body.conversationId, takeover.body.conversationId, "retries replay the owner's conversation");
  });

  test("parallel requests with the same key and body: one runs, the others are replayed or told to wait; never an error and at most one lead", async () => {
    const w = await world();
    const key = "key-parallel-abcdefgh";
    const results = await Promise.all(Array.from({ length: 6 }, () => w.chat({ message: "my sink is leaking" }, key)));
    for (const r of results) assert.ok([200, 409].includes(r.status), `unexpected ${r.status}`);
    assert.ok(results.some((r) => r.status === 200));
    const convs = new Set(results.filter((r) => r.status === 200).map((r) => r.body.conversationId));
    assert.equal(convs.size, 1, "all successful answers belong to one conversation");
    assert.equal(await count(w, "conversations"), 1);
    assert.ok((await count(w, "leads")) <= 1);
  });

  test("a stored 'could not save' answer is never replayed: the claim is given back", async () => {
    const w = await world();
    const key = "key-nosave-abcdefgh";
    const real = w.inner.run.bind(w.inner);
    w.inner.run = async (sql, p) => { if (/INSERT INTO conversations/.test(sql)) throw new Error("simulated outage"); return real(sql, p); };
    const a = await w.chat({ message: "my sink is leaking" }, key);
    w.inner.run = real;
    const row = await w.inner.first("SELECT status FROM chat_request_dedup WHERE business_id = 'acme' AND request_key = ?", [key]);
    assert.equal(row, null, `claim must be released after a failed save (first=${a.status})`);
    const b = await w.chat({ message: "my sink is leaking" }, key);
    assert.equal(b.status, 200); assert.ok(b.body.conversationId);
  });
});
