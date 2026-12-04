// Tenant-scoped, consent-first operational follow-up queue.
// This module records consent and schedules eligible jobs; provider delivery is a separate release gate.
import { DbError } from "./errors.js";
import { nowIso, newId, json, guard } from "./util.js";

const CHANNELS = new Set(["email", "sms"]);
const METHODS = new Set(["web_chat_explicit_yes", "inbound_explicit_yes"]);
const LEVEL_LIMITS = Object.freeze({ basic: 1, expanded: 3, advanced: 5 });

export function followUpsRepo(db, businessId, receptionistAccess, resolveEntitlement) {
  const B = businessId;
  const consents = {
    async grant({ leadId, channel, destination, method, confirmedByCustomer, now = nowIso() }) {
      if (!CHANNELS.has(channel) || !METHODS.has(method) || confirmedByCustomer !== true
        || typeof destination !== "string" || destination.length < 5 || destination.length > 254
        || !Number.isFinite(Date.parse(now))) throw new DbError("invalid_data", "explicit customer consent is required");
      return guard(async () => {
        const lead = await db.first("SELECT id, phone, email, emergency FROM leads WHERE id = ? AND business_id = ?", [leadId, B]);
        if (!lead || lead.emergency) throw new DbError("not_found", "eligible non-emergency lead not found");
        const expected = channel === "email" ? lead.email : lead.phone;
        if (!expected || expected !== destination) throw new DbError("invalid_data", "destination must match the customer's saved contact");
        const existing = await db.first("SELECT id, revoked_at FROM follow_up_consents WHERE business_id = ? AND lead_id = ? AND channel = ? AND destination = ?", [B, leadId, channel, destination]);
        if (existing?.revoked_at === null) return { id: existing.id, existing: true };
        const id = newId("fuc");
        await db.batch([
          ...(existing?.id ? [{ sql: "UPDATE follow_up_jobs SET status='cancelled', lease_token=NULL, lease_until=NULL, updated_at=? WHERE business_id=? AND consent_id=? AND status IN ('queued','sending')", params: [now, B, existing.id] }] : []),
          { sql: "INSERT INTO follow_up_consents (id,business_id,lead_id,channel,destination,consent_method,granted_at,revoked_at) VALUES (?,?,?,?,?,?,?,NULL) ON CONFLICT(business_id,lead_id,channel,destination) DO UPDATE SET consent_method=excluded.consent_method, granted_at=excluded.granted_at, revoked_at=NULL", params: [id, B, leadId, channel, destination, method, now] },
          { sql: "INSERT INTO audit_log (id,business_id,actor,action,target,detail,created_at) VALUES (?,?,?,?,?,?,?)", params: [newId("aud"), B, "customer", "follow_up_consent_granted", leadId, json({ channel, method }), now] },
        ]);
        const saved = await db.first("SELECT id FROM follow_up_consents WHERE business_id = ? AND lead_id = ? AND channel = ? AND destination = ?", [B, leadId, channel, destination]);
        return { id: saved.id, existing: false };
      });
    },
    async revoke({ leadId, channel = null, now = nowIso() }) {
      return guard(async () => {
        const whereChannel = channel && CHANNELS.has(channel) ? " AND channel = ?" : "";
        const params = [now, leadId, B, ...(whereChannel ? [channel] : [])];
        await db.batch([
          { sql: `UPDATE follow_up_consents SET revoked_at = ? WHERE lead_id = ? AND business_id = ? AND revoked_at IS NULL${whereChannel}`, params },
          { sql: `UPDATE follow_up_jobs SET status='cancelled', updated_at=? WHERE lead_id=? AND business_id=? AND status='queued'${whereChannel}`, params: [now, leadId, B, ...(whereChannel ? [channel] : [])] },
          { sql: "INSERT INTO audit_log (id,business_id,actor,action,target,detail,created_at) VALUES (?,?,?,?,?,?,?)", params: [newId("aud"), B, "customer", "follow_up_opt_out", leadId, json({ channel }), now] },
        ]);
      });
    },
    async activeForLead(leadId) {
      return guard(() => db.all("SELECT id, channel, destination, granted_at FROM follow_up_consents WHERE business_id = ? AND lead_id = ? AND revoked_at IS NULL", [B, leadId]));
    },
  };

  return Object.freeze({
    consents,
    async schedule({ leadId, sequenceNo = 1, dueAt, now = nowIso() }) {
      if (!Number.isInteger(sequenceNo) || sequenceNo < 1 || sequenceNo > 5 || !Number.isFinite(Date.parse(dueAt)) || !Number.isFinite(Date.parse(now))) throw new DbError("invalid_data", "invalid follow-up schedule");
      const paid = await receptionistAccess(now);
      if (!paid?.allowed) return { scheduled: false, reason: "subscription_inactive" };
      const entitlement = await resolveEntitlement("follow_up");
      const max = LEVEL_LIMITS[entitlement?.value];
      if (!entitlement?.allowed || !max || sequenceNo > max) return { scheduled: false, reason: "follow_up_not_included" };
      return guard(async () => {
        const lead = await db.first("SELECT id, conversation_id, emergency FROM leads WHERE id = ? AND business_id = ?", [leadId, B]);
        if (!lead || lead.emergency) return { scheduled: false, reason: "ineligible_lead" };
        const active = await db.all("SELECT id,channel,destination FROM follow_up_consents WHERE business_id = ? AND lead_id = ? AND revoked_at IS NULL", [B, leadId]);
        if (!active.length) return { scheduled: false, reason: "consent_required" };
        let created = 0;
        for (const c of active) {
          const key = `followup:${leadId}:${c.channel}:${c.destination}:${c.granted_at}:${sequenceNo}`;
          const r = await db.run("INSERT INTO follow_up_jobs (id,business_id,lead_id,conversation_id,consent_id,channel,recipient,sequence_no,due_at,status,idempotency_key,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,'queued',?,?,?) ON CONFLICT(business_id,idempotency_key) DO NOTHING",
            [newId("fuj"), B, leadId, lead.conversation_id, c.id, c.channel, c.destination, sequenceNo, dueAt, key, now, now]);
          created += r.changes;
        }
        return { scheduled: created > 0, created };
      });
    },
    async cancelForCustomerReply(conversationId, now = nowIso()) {
      return guard(async () => {
        const sent = await db.first("SELECT 1 AS sent FROM follow_up_jobs WHERE business_id=? AND conversation_id=? AND status IN ('sent','delivered') AND sent_at IS NOT NULL AND sent_at<=? LIMIT 1", [B, conversationId, now]);
        if (!sent) return { cancelled: 0, matched: false };
        const lead = await db.first("SELECT lead_id FROM conversations WHERE id=? AND business_id=?", [conversationId, B]);
        if (!lead?.lead_id) return { cancelled: 0, matched: false };
        await db.batch([
          { sql: "UPDATE follow_up_jobs SET status='cancelled', updated_at=? WHERE business_id=? AND conversation_id=? AND status='queued'", params: [now, B, conversationId] },
          { sql: "UPDATE follow_up_consents SET revoked_at=? WHERE business_id=? AND lead_id=? AND revoked_at IS NULL", params: [now, B, lead.lead_id] },
          { sql: "INSERT INTO audit_log (id,business_id,actor,action,target,detail,created_at) VALUES (?,?,?,?,?,?,?)", params: [newId("aud"), B, "customer", "follow_up_stopped_after_reply", lead.lead_id, json({ source: "customer_reply" }), now] },
        ]);
        return { cancelled: 1, matched: true };
      });
    },
    async listDue({ now = nowIso(), limit = 20 } = {}) {
      const paid = await receptionistAccess(now);
      if (!paid?.allowed) {
        await guard(() => db.run("UPDATE follow_up_jobs SET status='cancelled', updated_at=? WHERE business_id=? AND status='queued'", [now, B]));
        return [];
      }
      return guard(async () => db.all(
        `SELECT j.* FROM follow_up_jobs j JOIN follow_up_consents c ON c.id=j.consent_id AND c.business_id=j.business_id
         JOIN leads l ON l.id=j.lead_id AND l.business_id=j.business_id
         WHERE j.business_id=? AND j.status='queued' AND COALESCE(j.next_attempt_at,j.due_at)<=? AND c.revoked_at IS NULL AND l.emergency=0
         ORDER BY COALESCE(j.next_attempt_at,j.due_at), j.created_at LIMIT ?`, [B, now, Math.min(Math.max(1, limit | 0), 100)]));
    },
    async listForLead(leadId) {
      return guard(() => db.all("SELECT id,channel,sequence_no,due_at,status,last_error FROM follow_up_jobs WHERE business_id=? AND lead_id=? ORDER BY sequence_no,created_at", [B, leadId]));
    },
  });
}
