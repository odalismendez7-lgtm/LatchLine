import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { SqliteAdapter } from "../src/db/sqlite-adapter.js";
import { migrate } from "../src/db/migrate-node.js";
import { forBusiness, platformRepo } from "../src/db/tenant.js";
import { dispatchFollowUps, MockFollowUpProvider } from "../src/followups/dispatcher.js";

const NOW = "2026-12-03T12:00:00.000Z";
async function setup() {
  const db = new SqliteAdapter(":memory:"); migrate(db); const p = platformRepo(db);
  await p.createBusiness({ id: "fu-dispatch", name: "FollowUp Plumbing", industry: "plumbing", siteKey: "sk_fu_dispatch_001", origins: ["https://fu.example"] });
  await db.run("INSERT INTO business_subscriptions (business_id,plan_id,status,period_start,period_end,updated_at) VALUES (?,?, 'active',?,?,?)", ["fu-dispatch", "growth", "2026-12-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z", NOW]);
  const A = forBusiness(db, "fu-dispatch"), c = await A.conversations.create();
  const lead = await A.leads.create(c.id, { phone: "+15125550142", email: "customer@example.com", issueText: "leaking faucet", issueCategory: "leak", urgency: "can_wait" });
  await A.followUps.consents.grant({ leadId: lead.id, channel: "sms", destination: "+15125550142", method: "web_chat_explicit_yes", confirmedByCustomer: true, now: NOW });
  await A.followUps.schedule({ leadId: lead.id, sequenceNo: 1, dueAt: NOW, now: NOW });
  return { db, A, leadId: lead.id };
}

describe("mock-only follow-up dispatcher", () => {
  test("claims a consented due job and records simulated acceptance and delivery", async () => {
    const { A, leadId } = await setup(), provider = new MockFollowUpProvider();
    const result = await dispatchFollowUps({ followUps: A.followUps, provider, now: () => NOW });
    assert.deepEqual([result.claimed, result.accepted, result.delivered], [1, 1, 1]);
    assert.equal(provider.messageCount, 1);
    assert.equal((await A.followUps.listForLead(leadId))[0].status, "delivered");
  });
  test("second run does not send a completed job again", async () => {
    const { A } = await setup(), provider = new MockFollowUpProvider();
    await dispatchFollowUps({ followUps: A.followUps, provider, now: () => NOW });
    const second = await dispatchFollowUps({ followUps: A.followUps, provider, now: () => NOW });
    assert.equal(second.claimed, 0);
    assert.equal(provider.messageCount, 1);
  });
  test("rejects a real provider before claiming or sending anything", async () => {
    const { A, leadId } = await setup();
    await assert.rejects(dispatchFollowUps({ followUps: A.followUps, provider: { simulated: false, send: async () => ({ accepted: true, providerMessageId: "real" }) }, now: () => NOW }), /real follow-up providers are disabled/);
    assert.equal((await A.followUps.listForLead(leadId))[0].status, "queued");
  });
  test("simulated delivery failure is recorded as failed, not delivered", async () => {
    const { A, leadId } = await setup();
    const provider = new MockFollowUpProvider();
    provider.getDeliveryStatus = async () => ({ status: "failed", code: "simulated_rejection" });
    const result = await dispatchFollowUps({ followUps: A.followUps, provider, now: () => NOW });
    assert.deepEqual([result.accepted, result.delivered, result.failed], [1, 0, 1]);
    const row = (await A.followUps.listForLead(leadId))[0];
    assert.equal(row.status, "failed");
    assert.equal(row.last_error, "simulated_rejection");
  });
  test("provider failure uses repository retry policy and does not claim success", async () => {
    const { A, leadId } = await setup();
    const provider = { simulated: true, send: async () => { const e = new Error("temporary"); e.code = "temporary_error"; e.retryable = true; throw e; } };
    const result = await dispatchFollowUps({ followUps: A.followUps, provider, now: () => NOW });
    assert.deepEqual([result.accepted, result.retryScheduled], [0, 1]);
    const row = (await A.followUps.listForLead(leadId))[0];
    assert.equal(row.status, "queued");
    assert.equal(row.last_error, "temporary_error");
  });
  test("delivery receipts match exact provider identifiers and are idempotent", async () => {
    const { db, A, leadId } = await setup();
    const [job] = await A.followUps.claimDue({ now: NOW });
    await A.followUps.recordAccepted(job.id, job.lease_token, {
      providerId: "mock-provider", providerMessageId: "msg-123", now: NOW,
    });
    const wrongProvider = await A.followUps.recordDeliveryByProviderMessageId({
      providerId: "other-provider", providerMessageId: "msg-123", delivered: true, now: NOW,
    });
    assert.equal(wrongProvider.matched, false);
    const receipt = await A.followUps.recordDeliveryByProviderMessageId({
      providerId: "mock-provider", providerMessageId: "msg-123", delivered: true, now: NOW,
    });
    assert.deepEqual(receipt, { matched: true, delivered: true });
    const duplicate = await A.followUps.recordDeliveryByProviderMessageId({
      providerId: "mock-provider", providerMessageId: "msg-123", delivered: true, now: NOW,
    });
    assert.deepEqual(duplicate, { matched: false, delivered: false });
    assert.equal((await A.followUps.listForLead(leadId))[0].status, "delivered");
    const audits = await db.all("SELECT action FROM audit_log WHERE business_id=? AND target=? AND action='follow_up_delivered'", ["fu-dispatch", job.id]);
    assert.equal(audits.length, 1);
  });
});
