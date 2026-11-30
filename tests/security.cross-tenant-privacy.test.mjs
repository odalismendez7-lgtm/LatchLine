import { test } from "node:test";
import assert from "node:assert/strict";
import { SqliteAdapter } from "../src/db/sqlite-adapter.js";
import { migrate } from "../src/db/migrate-node.js";
import { forBusiness } from "../src/db/tenant.js";
import { MemoryStore } from "../src/ratelimit/limiter.js";
import { MockMailer } from "../src/auth/mailer.js";
import { createApp } from "../src/app.js";

const ORIGIN = "http://localhost";
const PASSWORD = "correct horse battery staple";

async function makeWorld() {
  const db = new SqliteAdapter(":memory:");
  migrate(db);
  const mailer = new MockMailer();
  const app = createApp({
    db,
    store: new MemoryStore(),
    salt: "cross-tenant-security-test-salt",
    accounts: { mailer, iterations: 1500, cfg: { unsafeFastHashForTests: true } },
  });

  async function call(method, path, { body, cookie, csrf } = {}) {
    const headers = {};
    if (method !== "GET") headers.Origin = ORIGIN;
    if (cookie) headers.Cookie = cookie;
    if (csrf) headers["X-CSRF-Token"] = csrf;
    let payload;
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(body);
    }
    const response = await app.fetch(new Request(ORIGIN + path, {
      method, headers, body: payload,
    }));
    const text = await response.text();
    let data = null;
    try { data = JSON.parse(text); } catch { /* non-JSON response */ }
    return { status: response.status, data, text, headers: response.headers };
  }

  async function signup(email, businessName) {
    assert.equal((await call("POST", "/api/auth/register", {
      body: { email, password: PASSWORD, businessName },
    })).status, 200);
    const token = mailer.last("verify_email", email).data.token;
    assert.equal((await call("POST", "/api/auth/verify-email", {
      body: { token },
    })).status, 200);
    const login = await call("POST", "/api/auth/login", {
      body: { email, password: PASSWORD },
    });
    assert.equal(login.status, 200, login.text);
    const cookie = login.headers.get("Set-Cookie").split(";")[0];
    const me = await call("GET", "/api/me", { cookie });
    return { cookie, csrf: login.data.csrf, bizId: me.data.businesses[0].id };
  }

  async function seedLead(businessId) {
    const tenant = forBusiness(db, businessId);
    const conversation = await tenant.conversations.create();
    await tenant.conversations.addMessage(conversation.id, {
      role: "customer", content: "Private Tenant A plumbing issue", meta: {},
    });
    const lead = await tenant.leads.create(conversation.id, {
      name: "Tenant A Customer",
      phone: "+12125550123",
      email: "tenant-a-customer@example.test",
      zip: "10001",
      issueText: "Private Tenant A plumbing issue",
      urgency: "can_wait",
      emergency: false,
      emergencyCategories: [],
      summary: "Tenant A private test lead",
    });
    return { leadId: lead.id, conversationId: conversation.id };
  }

  return { db, call, signup, seedLead };
}

test("cross-tenant privacy export and retention execution are denied without side effects", async () => {
  const w = await makeWorld();
  const ownerA = await w.signup("privacy-owner-a@acme.example", "Acme Plumbing");
  const ownerB = await w.signup("privacy-owner-b@other.example", "Other Plumbing");
  const { leadId, conversationId } = await w.seedLead(ownerA.bizId);

  const foreignLeadRead = await w.call(
    "GET",
    `/api/biz/${ownerB.bizId}/leads/${leadId}`,
    { cookie: ownerB.cookie },
  );
  assert.equal(foreignLeadRead.status, 404);

  const foreignLeadDelete = await w.call(
    "DELETE",
    `/api/biz/${ownerB.bizId}/leads/${leadId}`,
    { cookie: ownerB.cookie, csrf: ownerB.csrf, body: {} },
  );
  assert.equal(foreignLeadDelete.status, 404);

  const foreignConversationRead = await w.call(
    "GET",
    `/api/biz/${ownerB.bizId}/conversations/${conversationId}`,
    { cookie: ownerB.cookie },
  );
  assert.equal(foreignConversationRead.status, 404);

  const exportAttempt = await w.call(
    "GET",
    `/api/biz/${ownerA.bizId}/privacy/export`,
    { cookie: ownerB.cookie },
  );
  assert.equal(exportAttempt.status, 404);

  const retentionAttempt = await w.call(
    "POST",
    `/api/biz/${ownerA.bizId}/privacy/retention-run`,
    { cookie: ownerB.cookie, csrf: ownerB.csrf, body: {} },
  );
  assert.equal(retentionAttempt.status, 404);

  const ownerAStillHasLead = await w.call(
    "GET",
    `/api/biz/${ownerA.bizId}/leads/${leadId}`,
    { cookie: ownerA.cookie },
  );
  assert.equal(ownerAStillHasLead.status, 200);\n  assert.equal(ownerAStillHasLead.data.lead.id, leadId);
  assert.equal(ownerAStillHasLead.data.lead.email, "tenant-a-customer@example.test");
});
