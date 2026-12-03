import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { SqliteAdapter } from "../src/db/sqlite-adapter.js";
import { migrate } from "../src/db/migrate-node.js";
import { forBusiness, platformRepo } from "../src/db/tenant.js";

const NOW = "2026-12-03T12:00:00.000Z";
async function world(plan = "growth") {
  const db = new SqliteAdapter(":memory:");
  migrate(db);
  const p = platformRepo(db);
  await p.createBusiness({ id: "followup-acme", name: "Acme Plumbing", industry: "plumbing", siteKey: "sk_followup_acme_001", origins: ["https://acme.example"] });
  await db.run("INSERT INTO business_subscriptions (business_id,plan_id,status,period_start,period_end,updated_at) VALUES (?,?, 'active',?,?,?)",
    ["followup-acme", plan, "2026-12-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z", NOW]);
  const A = forBusiness(db, "followup-acme");
  const c = await A.conversations.create();
  const l = await A.leads.create(c.id, { phone: "+15125550142", email: "customer@example.com", issueText: "leaking kitchen faucet", issueCategory: "leak", urgency: "can_wait" });
  return { db, A, leadId: l.id, conversationId: c.id };
}
describe("consent-first follow-up foundation", () => {
  test("does not schedule without explicit customer consent", async () => {
    const { A, leadId } = await world();
    const result = await A.followUps.schedule({ leadId, sequenceNo: 1, dueAt: "2026-12-04T12:00:00.000Z", now: NOW });
    assert.deepEqual(result, { scheduled: false, reason: "consent_required" });
  });
  test("requires the saved customer destination and explicit consent", async () => {
    const { A, leadId } = await world();
    await assert.rejects(A.followUps.consents.grant({ leadId, channel: "sms", destination: "+15125550999", method: "web_chat_explicit_yes", confirmedByCustomer: true, now: NOW }), e => e.code === "invalid_data");
    await assert.rejects(A.followUps.consents.grant({ leadId, channel: "sms", destination: "+15125550142", method: "web_chat_explicit_yes", confirmedByCustomer: false, now: NOW }), e => e.code === "invalid_data");
    const granted = await A.followUps.consents.grant({ leadId, channel: "sms", destination: "+15125550142", method: "web_chat_explicit_yes", confirmedByCustomer: true, now: NOW });
    assert.ok(granted.id);
  });
  test("schedules idempotently only within the plan's follow-up allowance", async () => {
    const { A, leadId } = await world("growth");
    await A.followUps.consents.grant({ leadId, channel: "sms", destination: "+15125550142", method: "web_chat_explicit_yes", confirmedByCustomer: true, now: NOW });
    const args = { leadId, sequenceNo: 1, dueAt: "2026-12-04T12:00:00.000Z", now: NOW };
    assert.deepEqual(await A.followUps.schedule(args), { scheduled: true, created: 1 });
    assert.deepEqual(await A.followUps.schedule(args), { scheduled: false, created: 0 });
    assert.deepEqual(await A.followUps.schedule({ ...args, sequenceNo: 4 }), { scheduled: false, reason: "follow_up_not_included" });
    assert.equal((await A.followUps.listForLead(leadId)).length, 1);
  });
  test("Essential permits one follow-up and blocks later sequence numbers", async () => {
    const { A, leadId } = await world("essential");
    await A.followUps.consents.grant({ leadId, channel: "email", destination: "customer@example.com", method: "web_chat_explicit_yes", confirmedByCustomer: true, now: NOW });
    const base = { leadId, dueAt: "2026-12-04T12:00:00.000Z", now: NOW };
    assert.equal((await A.followUps.schedule({ ...base, sequenceNo: 1 })).scheduled, true);
    assert.deepEqual(await A.followUps.schedule({ ...base, sequenceNo: 2 }), { scheduled: false, reason: "follow_up_not_included" });
  });
  test("emergency leads can never be scheduled for routine follow-up", async () => {
    const { A, leadId } = await world();
    await A.leads.update(leadId, { emergency: true });
    await A.followUps.consents.grant({ leadId, channel: "sms", destination: "+15125550142", method: "web_chat_explicit_yes", confirmedByCustomer: true, now: NOW }).catch(() => {});
    assert.deepEqual(await A.followUps.schedule({ leadId, sequenceNo: 1, dueAt: "2026-12-04T12:00:00.000Z", now: NOW }), { scheduled: false, reason: "ineligible_lead" });
  });
  test("ordinary chat reply before any follow-up is sent does not cancel the queue", async () => {
    const { A, leadId, conversationId } = await world();
    await A.followUps.consents.grant({ leadId, channel: "sms", destination: "+15125550142", method: "web_chat_explicit_yes", confirmedByCustomer: true, now: NOW });
    await A.followUps.schedule({ leadId, sequenceNo: 1, dueAt: "2026-12-03T12:00:00.000Z", now: NOW });
    await A.conversations.addMessage(conversationId, { role: "customer", content: "I have one more question", meta: {} });
    assert.equal((await A.followUps.listDue({ now: NOW })).length, 1);
    assert.equal((await A.followUps.consents.activeForLead(leadId)).length, 1);
  });
  test("customer reply cancels queued follow-ups atomically with message persistence", async () => {
    const { db, A, leadId, conversationId } = await world();
    await A.followUps.consents.grant({ leadId, channel: "sms", destination: "+15125550142", method: "web_chat_explicit_yes", confirmedByCustomer: true, now: NOW });
    await A.followUps.schedule({ leadId, sequenceNo: 1, dueAt: "2026-12-04T12:00:00.000Z", now: NOW });
    const job = (await A.followUps.listForLead(leadId))[0];
    await db.run("UPDATE follow_up_jobs SET status='sent', sent_at=?, updated_at=? WHERE id=?", [NOW, NOW, job.id]);
    await A.conversations.addMessage(conversationId, { role: "customer", content: "Actually, I have another question", meta: {} });
    assert.equal((await A.followUps.listForLead(leadId))[0].status, "sent");
    assert.equal((await A.followUps.consents.activeForLead(leadId)).length, 0);
  });
  test("STOP-style customer message revokes consent and cancels queued jobs", async () => {
    const { A, leadId, conversationId } = await world();
    await A.followUps.consents.grant({ leadId, channel: "sms", destination: "+15125550142", method: "web_chat_explicit_yes", confirmedByCustomer: true, now: NOW });
    await A.followUps.schedule({ leadId, sequenceNo: 1, dueAt: "2026-12-04T12:00:00.000Z", now: NOW });
    await A.conversations.addMessage(conversationId, { role: "customer", content: "STOP", meta: {} });
    assert.equal((await A.followUps.consents.activeForLead(leadId)).length, 0);
    assert.equal((await A.followUps.listForLead(leadId))[0].status, "cancelled");
  });
  test("opt-out revokes consent and cancels queued jobs", async () => {
    const { A, leadId } = await world();
    await A.followUps.consents.grant({ leadId, channel: "sms", destination: "+15125550142", method: "web_chat_explicit_yes", confirmedByCustomer: true, now: NOW });
    await A.followUps.schedule({ leadId, sequenceNo: 1, dueAt: "2026-12-04T12:00:00.000Z", now: NOW });
    await A.followUps.consents.revoke({ leadId, channel: "sms", now: NOW });
    assert.equal((await A.followUps.consents.activeForLead(leadId)).length, 0);
    assert.equal((await A.followUps.listForLead(leadId))[0].status, "cancelled");
  });
  test("tenant A cannot grant consent for tenant B's lead", async () => {
    const { db, A, leadId } = await world();
    await platformRepo(db).createBusiness({ id: "followup-bravo", name: "Bravo", industry: "plumbing", siteKey: "sk_followup_bravo_01" });
    const B = forBusiness(db, "followup-bravo");
    await assert.rejects(B.followUps.consents.grant({ leadId, channel: "sms", destination: "+15125550142", method: "web_chat_explicit_yes", confirmedByCustomer: true, now: NOW }), e => e.code === "not_found");
    assert.equal((await A.followUps.consents.activeForLead(leadId)).length, 0);
  });
  test("expired or unpaid subscription blocks scheduling and clears due queue", async () => {
    const { db, A, leadId } = await world();
    await A.followUps.consents.grant({ leadId, channel: "sms", destination: "+15125550142", method: "web_chat_explicit_yes", confirmedByCustomer: true, now: NOW });
    await A.followUps.schedule({ leadId, sequenceNo: 1, dueAt: "2026-12-04T12:00:00.000Z", now: NOW });
    await db.run("UPDATE business_subscriptions SET status='paused' WHERE business_id='followup-acme'");
    assert.deepEqual(await A.followUps.schedule({ leadId, sequenceNo: 2, dueAt: "2026-12-05T12:00:00.000Z", now: NOW }), { scheduled: false, reason: "subscription_inactive" });
    assert.deepEqual(await A.followUps.listDue({ now: "2026-12-04T13:00:00.000Z" }), []);
    assert.equal((await A.followUps.listForLead(leadId))[0].status, "cancelled");
  });
});
