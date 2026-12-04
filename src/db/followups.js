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
      if (channel !== null && !CHANNELS.has(channel)) throw new DbError("invalid_data", "unknown follow-up channel");
      return guard(async () => {
        const whereChannel = channel && CHANNELS.has(channel) ? " AND channel = ?" : "";
        const params = [now, leadId, B, ...(whereChannel ? [channel] : [])];
        await db.batch([
          { sql: `UPDATE follow_up_consents SET revoked_at = ? WHERE lead_id = ? AND business_id = ? AND revoked_at IS NULL${whereChannel}`, params },
          { sql: `UPDATE follow_up_jobs SET status='cancelled', lease_token=NULL, lease_until=NULL, updated_at=? WHERE lead_id=? AND business_id=? AND status IN ('queued','sending')${whereChannel}`, params: [now, leadId, B, ...(whereChannel ? [channel] : [])] },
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
    async getSchedule({ now = nowIso() } = {}) {
      if (!Number.isFinite(Date.parse(now))) throw new DbError("invalid_data", "invalid follow-up schedule time");
      const paid = await receptionistAccess(now);
      if (!paid?.allowed) return { allowed: false, reason: "subscription_inactive", level: null, delaysMinutes: [], paths: [] };
      const entitlement = await resolveEntitlement("follow_up");
      const defaults = {
        basic: [24 * 60],
        expanded: [24 * 60, 3 * 24 * 60, 7 * 24 * 60],
        advanced: [24 * 60, 3 * 24 * 60, 7 * 24 * 60, 14 * 24 * 60, 30 * 24 * 60],
      };
      const allowed = entitlement?.allowed ? defaults[entitlement.value] : null;
      if (!allowed) return { allowed: false, reason: "follow_up_not_included", level: null, delaysMinutes: [], paths: [] };
      const row = await db.first("SELECT delays_minutes_json, paths_json FROM follow_up_settings WHERE business_id = ?", [B]);
      let delays = allowed;
      let paths = [];
      if (row) {
        try {
          const stored = JSON.parse(row.delays_minutes_json);
          if (Array.isArray(stored) && stored.length === allowed.length
            && stored.every((n, i) => Number.isInteger(n) && n >= 5 && n <= 43200 && (i === 0 || n > stored[i - 1]))) delays = stored;
        } catch { /* corrupted configuration safely falls back to tier defaults */ }
        if (entitlement.value === "advanced") {
          try {
            const storedPaths = JSON.parse(row.paths_json || "[]");
            if (Array.isArray(storedPaths) && storedPaths.length <= 10 && storedPaths.every((p) =>
              p && typeof p === "object" && !Array.isArray(p)
              && typeof p.category === "string" && (/^[a-z0-9_-]{1,40}$/.test(p.category) || p.category === "*")
              && Array.isArray(p.statuses) && p.statuses.length > 0 && p.statuses.length <= 4
              && p.statuses.every((s) => ["new", "contacted", "won", "lost", "*"].includes(s))
              && Array.isArray(p.delaysMinutes) && p.delaysMinutes.length === allowed.length
              && p.delaysMinutes.every((n, i) => Number.isInteger(n) && n >= 5 && n <= 43200 && (i === 0 || n > p.delaysMinutes[i - 1])))) {
              paths = storedPaths;
            }
          } catch { /* malformed stored branches are ignored safely */ }
        }
      }
      return { allowed: true, level: entitlement.value, delaysMinutes: [...delays], paths, customized: !!row };
    },
    async setSchedule({ delaysMinutes, paths, actor = "business_owner", now = nowIso() } = {}) {
      const current = await this.getSchedule({ now });
      if (!current.allowed) return { saved: false, reason: current.reason };
      if (!Array.isArray(delaysMinutes) || delaysMinutes.length !== current.delaysMinutes.length
        || !delaysMinutes.every((n, i) => Number.isInteger(n) && n >= 5 && n <= 43200 && (i === 0 || n > delaysMinutes[i - 1]))) {
        throw new DbError("invalid_data", "follow-up delays must be increasing minute values within the plan allowance");
      }
      let nextPaths = current.paths;
      if (paths !== undefined) {
        if (current.level !== "advanced" || !Array.isArray(paths) || paths.length > 10) {
          throw new DbError("invalid_data", "conditional follow-up paths are available only on Elite");
        }
        const valid = paths.every((p) => p && typeof p === "object" && !Array.isArray(p)
          && typeof p.category === "string" && (/^[a-z0-9_-]{1,40}$/.test(p.category) || p.category === "*")
          && Array.isArray(p.statuses) && p.statuses.length > 0 && p.statuses.length <= 4
          && p.statuses.every((s) => ["new", "contacted", "won", "lost", "*"].includes(s))
          && Array.isArray(p.delaysMinutes) && p.delaysMinutes.length === current.delaysMinutes.length
          && p.delaysMinutes.every((n, i) => Number.isInteger(n) && n >= 5 && n <= 43200 && (i === 0 || n > p.delaysMinutes[i - 1])));
        const keys = paths.map((p) => `${p.category}:${[...p.statuses].sort().join(",")}`);
        if (!valid || new Set(keys).size !== keys.length) throw new DbError("invalid_data", "each Elite path needs a unique category/status match and valid increasing delays");
        nextPaths = paths.map((p) => ({ category: p.category, statuses: [...p.statuses], delaysMinutes: [...p.delaysMinutes] }));
      }
      await db.batch([
        { sql: "INSERT INTO follow_up_settings (business_id,delays_minutes_json,paths_json,updated_by,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(business_id) DO UPDATE SET delays_minutes_json=excluded.delays_minutes_json,paths_json=excluded.paths_json,updated_by=excluded.updated_by,updated_at=excluded.updated_at",
          params: [B, json(delaysMinutes), json(nextPaths), typeof actor === "string" && actor.length <= 120 ? actor : "business_owner", now] },
        { sql: "INSERT INTO audit_log (id,business_id,actor,action,target,detail,created_at) VALUES (?,?,?,?,?,?,?)",
          params: [newId("aud"), B, typeof actor === "string" && actor.length <= 120 ? actor : "business_owner", "follow_up_schedule_updated", B, json({ sequenceCount: delaysMinutes.length, conditionalPathCount: nextPaths.length }), now] },
      ]);
      return { saved: true, ...(await this.getSchedule({ now })) };
    },
    async scheduleDefaultSequence({ leadId, delaysMinutes = null, now = nowIso() } = {}) {
      if (!Number.isFinite(Date.parse(now))) throw new DbError("invalid_data", "invalid follow-up schedule time");
      const config = await this.getSchedule({ now });
      if (!config.allowed) return { scheduled: false, reason: config.reason, created: 0 };
      let delays = delaysMinutes ?? config.delaysMinutes;
      let selectedPath = null;
      if (delaysMinutes === null && config.level === "advanced" && config.paths.length) {
        const lead = await db.first("SELECT issue_category, status FROM leads WHERE id = ? AND business_id = ?", [leadId, B]);
        if (lead) selectedPath = config.paths.find((p) =>
          (p.category === "*" || p.category === String(lead.issue_category || "unspecified").toLowerCase())
          && (p.statuses.includes("*") || p.statuses.includes(lead.status))) ?? null;
        if (selectedPath) delays = selectedPath.delaysMinutes;
      }
      if (!Array.isArray(delays) || delays.length !== config.delaysMinutes.length
        || !delays.every((n, i) => Number.isInteger(n) && n >= 5 && n <= 43200 && (i === 0 || n > delays[i - 1]))) {
        throw new DbError("invalid_data", "follow-up delays must be increasing minute values within the plan allowance");
      }
      let created = 0;
      for (let i = 0; i < delays.length; i++) {
        const dueAt = new Date(Date.parse(now) + delays[i] * 60000).toISOString();
        const result = await this.schedule({ leadId, sequenceNo: i + 1, dueAt, now });
        if (!result.scheduled && result.reason) return { scheduled: created > 0, created, reason: result.reason };
        created += result.created ?? 0;
      }
      return { scheduled: created > 0, created, sequences: delays.length, matchedPath: selectedPath ? { category: selectedPath.category, statuses: selectedPath.statuses } : null };
    },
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
        const active = await db.all("SELECT id,channel,destination,granted_at FROM follow_up_consents WHERE business_id = ? AND lead_id = ? AND revoked_at IS NULL", [B, leadId]);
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
          { sql: "UPDATE follow_up_jobs SET status='cancelled', lease_token=NULL, lease_until=NULL, updated_at=? WHERE business_id=? AND conversation_id=? AND status IN ('queued','sending')", params: [now, B, conversationId] },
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

    // Claiming is compare-and-set; concurrent workers cannot own the same lease.
    // An expired in-flight send is marked delivery_unknown, never blindly resent.
    async claimDue({ now = nowIso(), limit = 10, leaseMs = 60000 } = {}) {
      if (!Number.isFinite(Date.parse(now)) || !Number.isInteger(leaseMs) || leaseMs < 5000 || leaseMs > 900000) {
        throw new DbError("invalid_data", "invalid follow-up claim window");
      }
      const paid = await receptionistAccess(now);
      if (!paid?.allowed) {
        await guard(() => db.run("UPDATE follow_up_jobs SET status='cancelled', lease_token=NULL, lease_until=NULL, updated_at=? WHERE business_id=? AND status='queued'", [now, B]));
        return [];
      }
      return guard(async () => {
        const expired = await db.all("SELECT id FROM follow_up_jobs WHERE business_id=? AND status='sending' AND lease_until<=?", [B, now]);
        for (const row of expired) {
          await db.run("UPDATE follow_up_jobs SET status='failed', lease_token=NULL, lease_until=NULL, last_error='delivery_unknown', updated_at=? WHERE id=? AND business_id=? AND status='sending' AND lease_until<=?", [now, row.id, B, now]);
        }
        const due = await db.all(
          "SELECT j.id FROM follow_up_jobs j JOIN follow_up_consents c ON c.id=j.consent_id AND c.business_id=j.business_id JOIN leads l ON l.id=j.lead_id AND l.business_id=j.business_id WHERE j.business_id=? AND j.status='queued' AND COALESCE(j.next_attempt_at,j.due_at)<=? AND c.revoked_at IS NULL AND l.emergency=0 ORDER BY COALESCE(j.next_attempt_at,j.due_at),j.created_at LIMIT ?",
          [B, now, Math.min(Math.max(1, limit | 0), 50)]);
        const claimed = [];
        for (const row of due) {
          const token = newId("ful");
          const until = new Date(Date.parse(now) + leaseMs).toISOString();
          const changed = await db.run("UPDATE follow_up_jobs SET status='sending',attempts=attempts+1,lease_token=?,lease_until=?,updated_at=? WHERE id=? AND business_id=? AND status='queued' AND COALESCE(next_attempt_at,due_at)<=?", [token, until, now, row.id, B, now]);
          if (changed.changes !== 1) continue;
          claimed.push(await db.first("SELECT * FROM follow_up_jobs WHERE id=? AND business_id=? AND lease_token=?", [row.id, B, token]));
        }
        return claimed;
      });
    },
    async recordAccepted(id, leaseToken, { providerId = null, providerMessageId, now = nowIso() } = {}) {
      if (typeof leaseToken !== "string" || !leaseToken || typeof providerMessageId !== "string" || !providerMessageId) {
        throw new DbError("invalid_data", "provider acceptance identifiers are required");
      }
      return guard(async () => {
        const result = await db.batch([
          { sql: "UPDATE follow_up_jobs SET status='sent',provider_id=?,provider_message_id=?,sent_at=?,lease_token=NULL,lease_until=NULL,last_error=NULL,updated_at=? WHERE id=? AND business_id=? AND status='sending' AND lease_token=?", params: [providerId, providerMessageId, now, now, id, B, leaseToken] },
          { sql: "INSERT INTO audit_log (id,business_id,actor,action,target,detail,created_at) VALUES (?,?,?,?,?,?,?)", params: [newId("aud"), B, "system", "follow_up_provider_accepted", id, json({ providerId: providerId ?? "provider" }), now] },
        ]);
        if (result[0].changes !== 1) throw new DbError("not_found", "follow-up lease is no longer active");
        return { accepted: true, delivered: false };
      });
    },
    async recordFailure(id, leaseToken, { code, retryable = false, now = nowIso(), retryAt = null } = {}) {
      const safe = typeof code === "string" && /^[a-z0-9_]{1,60}$/.test(code) ? code : "provider_error";
      return guard(async () => {
        const job = await db.first("SELECT attempts,max_attempts FROM follow_up_jobs WHERE id=? AND business_id=? AND status='sending' AND lease_token=?", [id, B, leaseToken]);
        if (!job) throw new DbError("not_found", "follow-up lease is no longer active");
        const retry = retryable === true && job.attempts < job.max_attempts;
        const delay = Math.min(3600000, 30000 * (2 ** Math.max(0, job.attempts - 1)));
        const next = retry ? (retryAt && Number.isFinite(Date.parse(retryAt)) ? retryAt : new Date(Date.parse(now) + delay).toISOString()) : null;
        const result = await db.run("UPDATE follow_up_jobs SET status=?,next_attempt_at=?,last_error=?,lease_token=NULL,lease_until=NULL,updated_at=? WHERE id=? AND business_id=? AND status='sending' AND lease_token=?", [retry ? "queued" : "failed", next, safe, now, id, B, leaseToken]);
        if (result.changes !== 1) throw new DbError("not_found", "follow-up lease is no longer active");
        return { requeued: retry, nextAttemptAt: next };
      });
    },
    // A provider's acceptance is not delivery; only its authenticated callback may set delivered.
    async recordDelivery(id, { delivered, code = null, now = nowIso() } = {}) {
      return guard(async () => {
        const safe = typeof code === "string" && /^[a-z0-9_]{1,60}$/.test(code) ? code : "delivery_failed";
        const result = await db.batch([
          { sql: "UPDATE follow_up_jobs SET status=?,delivered_at=?,last_error=?,updated_at=? WHERE id=? AND business_id=? AND status='sent'", params: [delivered === true ? "delivered" : "failed", delivered === true ? now : null, delivered === true ? null : safe, now, id, B] },
          { sql: "INSERT INTO audit_log (id,business_id,actor,action,target,detail,created_at) SELECT ?,?, 'system', ?, ?, ?, ? WHERE changes() = 1", params: [newId("aud"), B, delivered === true ? "follow_up_delivered" : "follow_up_delivery_failed", id, json({ code: delivered === true ? null : safe }), now] },
        ]);
        if (result[0].changes !== 1) return { matched: false };
        return { matched: true, delivered: delivered === true };
      });
    },
    // Resolve a delivery receipt using the provider's exact identifiers inside this tenant.
    // The callback route must authenticate the provider before calling this method.
    async recordDeliveryByProviderMessageId({ providerId, providerMessageId, delivered, code = null, now = nowIso() } = {}) {
      if (typeof providerId !== "string" || !providerId || providerId.length > 80
        || typeof providerMessageId !== "string" || !providerMessageId || providerMessageId.length > 200
        || typeof delivered !== "boolean" || !Number.isFinite(Date.parse(now))) {
        throw new DbError("invalid_data", "valid provider delivery receipt is required");
      }
      const safe = typeof code === "string" && /^[a-z0-9_]{1,60}$/.test(code) ? code : "delivery_failed";
      return guard(async () => {
        const result = await db.batch([
          { sql: "UPDATE follow_up_jobs SET status=?,delivered_at=?,last_error=?,updated_at=? WHERE business_id=? AND provider_id=? AND provider_message_id=? AND status='sent'",
            params: [delivered ? "delivered" : "failed", delivered ? now : null, delivered ? null : safe, now, B, providerId, providerMessageId] },
          { sql: "INSERT INTO audit_log (id,business_id,actor,action,target,detail,created_at) SELECT ?,?, 'system', ?, id, ?, ? FROM follow_up_jobs WHERE changes()=1 AND business_id=? AND provider_id=? AND provider_message_id=? AND status=? AND updated_at=?",
            params: [newId("aud"), B, delivered ? "follow_up_delivered" : "follow_up_delivery_failed", json({ code: delivered ? null : safe }), now, B, providerId, providerMessageId, delivered ? "delivered" : "failed", now] },
        ]);
        return { matched: result[0].changes === 1, delivered: result[0].changes === 1 && delivered };
      });
    },
    async listForLead(leadId) {
      return guard(() => db.all("SELECT id,channel,sequence_no,due_at,status,last_error,attempts,max_attempts,sent_at,delivered_at FROM follow_up_jobs WHERE business_id=? AND lead_id=? ORDER BY sequence_no,created_at", [B, leadId]));
    },
  });
}
