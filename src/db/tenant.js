// Tenant-scoped data access. Every business-owned row is reached through
// forBusiness(db, id), which returns a frozen handle whose every SQL statement
// binds that business_id. There is deliberately no method that takes a
// business_id from a caller-supplied argument after the handle is made, and no
// "list all leads" method. The database also enforces tenant consistency with
// composite foreign keys (migrations/0001_init.sql). Two layers, both tested.

import { DbError } from "./errors.js";
import { resolveAlwaysOnFeature } from "../billing/plans.js";
import { nowIso, newId, json, parse, guard, CONTACT_MISSING } from "./util.js";
import { notificationsRepo, CONFIRMATION_WINDOW_MS } from "./notifications.js";
import { membersRepo } from "./members.js";
import { contactVerifyRepo } from "./contactVerify.js";
import { dashboardRepo } from "./dashboard.js";
import { followUpsRepo } from "./followups.js";

// ---------- platform level (not tenant data): resolve a public site key ----------

export function platformRepo(db) {
  return Object.freeze({
    async businessBySiteKey(siteKey) {
      if (typeof siteKey !== "string" || siteKey.length < 8 || siteKey.length > 128) return null;
      return guard(async () => {
        const b = await db.first("SELECT id, name, industry, status FROM businesses WHERE site_key = ?", [siteKey]);
        if (!b) return null;
        const origins = await db.all("SELECT origin FROM business_origins WHERE business_id = ?", [b.id]);
        return { ...b, origins: origins.map((o) => o.origin) };
      });
    },
    async createBusiness({ id, name, industry, siteKey, origins = [] }) {
      return guard(async () => {
        const t = nowIso();
        await db.batch([
          { sql: "INSERT INTO businesses (id, name, industry, site_key, created_at) VALUES (?,?,?,?,?)", params: [id, name, industry, siteKey, t] },
          ...origins.map((o) => ({ sql: "INSERT INTO business_origins (business_id, origin) VALUES (?,?)", params: [id, o] })),
          { sql: "INSERT INTO audit_log (id, business_id, actor, action, target, detail, created_at) VALUES (?,?,?,?,?,?,?)", params: [newId("aud"), id, "system", "business_created", id, "{}", t] },
        ]);
        return { id };
      });
    },
    async widgetSettingsForBusiness(businessId) {
      if (typeof businessId !== "string" || businessId.length < 2 || businessId.length > 80) return null;
      return guard(async () => {
        const b = await db.first("SELECT site_key, status FROM businesses WHERE id = ?", [businessId]);
        if (!b) return null;
        const rows = await db.all("SELECT origin FROM business_origins WHERE business_id = ? ORDER BY origin", [businessId]);
        return { siteKey: b.site_key, status: b.status, origins: rows.map((r) => r.origin) };
      });
    },
    async addBusinessOrigin(businessId, origin) {
      return guard(async () => {
        const r = await db.run("INSERT OR IGNORE INTO business_origins (business_id, origin) SELECT ?, ? WHERE EXISTS (SELECT 1 FROM businesses WHERE id = ? AND status = 'active')", [businessId, origin, businessId]);
        return { added: r.changes === 1 };
      });
    },
    async removeBusinessOrigin(businessId, origin) {
      return guard(async () => {
        const r = await db.run("DELETE FROM business_origins WHERE business_id = ? AND origin = ?", [businessId, origin]);
        return { removed: r.changes === 1 };
      });
    },
    async isKnownOrigin(origin) {
      if (typeof origin !== "string" || origin.length > 200) return false;
      return guard(async () => !!(await db.first(
        "SELECT 1 AS x FROM business_origins o JOIN businesses b ON b.id = o.business_id WHERE o.origin = ? AND b.status = 'active' LIMIT 1", [origin])));
    },
    async activeBusinessIds(limit = 500) {
      return guard(async () => (await db.all("SELECT id FROM businesses WHERE status = 'active' ORDER BY id LIMIT ?", [Math.min(Math.max(1, limit | 0), 1000)])).map((r) => r.id));
    },
    // Dispatcher entry point: which businesses have notifications ready to send.
    // Returns ids only; all further access goes through forBusiness(db, id).
    async businessesWithDueNotifications(nowIsoString = nowIso(), limit = 50) {
      // Real work first (queued or lease-expired, oldest first); businesses that only have "sent, waiting for a delivery
      // report" come after, and only while the report is still plausible (CONFIRMATION_WINDOW_MS), so an email provider that
      // never reports delivery cannot occupy the limited slots forever.
      const since = new Date(new Date(nowIsoString).getTime() - CONFIRMATION_WINDOW_MS).toISOString();
      return guard(async () => (await db.all(
        `SELECT business_id, MIN(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) AS sent_only, MIN(COALESCE(next_attempt_at, lease_until, sent_at)) AS due FROM notifications
          WHERE (status = 'queued' AND next_attempt_at <= ?) OR (status = 'sending' AND lease_until < ?) OR (status = 'sent' AND sent_at >= ?)
          GROUP BY business_id ORDER BY sent_only, due LIMIT ?`, [nowIsoString, nowIsoString, since, Math.min(Math.max(1, limit | 0), 200)])).map((r) => r.business_id));
    },
    async ping() { return guard(() => db.ping()); },
  });
}

// ---------- tenant level ----------

// Tier values may be booleans (feature switches), non-empty strings
// (capability levels), or non-empty arrays (e.g. supported languages).
// Explicit false/null/empty values remain disabled.
const isEntitlementEnabled = (value) =>
  value === true
  || (typeof value === "string" && value.length > 0)
  || (Array.isArray(value) && value.length > 0)
  || (value !== null && typeof value === "object" && !Array.isArray(value) && value.enabled === true);

const shapeLead = (r) => ({ ...r, emergency: !!r.emergency, emergency_categories: parse(r.emergency_categories, []), contact_missing: !r.phone && !r.email });

export function forBusiness(db, businessId) {
  if (typeof businessId !== "string" || businessId.length < 2) throw new DbError("unknown_business", "forBusiness needs a business id");
  const B = businessId;

  const audit = (action, target, detail = {}) => ({
    sql: "INSERT INTO audit_log (id, business_id, actor, action, target, detail, created_at) VALUES (?,?,?,?,?,?,?)",
    params: [newId("aud"), B, "system", action, target ?? null, json(detail), nowIso()],
  });

  const conversations = {
    async create() {
      return guard(async () => {
        const id = newId("cnv"), t = nowIso();
        await db.run("INSERT INTO conversations (id, business_id, created_at, updated_at) VALUES (?,?,?,?)", [id, B, t, t]);
        return { id, status: "open", state: {}, urgent: false, leadId: null, messageCount: 0 };
      });
    },
    async get(id) {
      return guard(async () => {
        const r = await db.first("SELECT * FROM conversations WHERE id = ? AND business_id = ?", [id, B]);
        return r && { id: r.id, status: r.status, state: parse(r.state, {}), urgent: !!r.urgent, leadId: r.lead_id, messageCount: r.message_count };
      });
    },
    async save(id, { state, status, urgent }) {
      return guard(async () => {
        const r = await db.run(
          "UPDATE conversations SET state = ?, status = ?, urgent = ?, updated_at = ? WHERE id = ? AND business_id = ?",
          [json(state), status, urgent ? 1 : 0, nowIso(), id, B]);
        if (r.changes !== 1) throw new DbError("not_found", "conversation not found for this business");
      });
    },
    async addMessage(conversationId, { role, content, meta }) {
      return guard(async () => {
        const id = newId("msg"), t = nowIso();
        await db.batch([
          { sql: "INSERT INTO messages (id, business_id, conversation_id, role, content, meta, created_at) VALUES (?,?,?,?,?,?,?)", params: [id, B, conversationId, role, String(content).slice(0, 4000), json(meta), t] },
          { sql: "UPDATE conversations SET message_count = message_count + 1, updated_at = ? WHERE id = ? AND business_id = ?", params: [t, conversationId, B] },
          { sql: "UPDATE follow_up_jobs SET status = 'cancelled', updated_at = ? WHERE business_id = ? AND conversation_id = ? AND status = 'queued' AND ? = 'customer' AND ? = 0 AND EXISTS (SELECT 1 FROM follow_up_jobs sent WHERE sent.business_id = ? AND sent.conversation_id = ? AND sent.status IN ('sent','delivered') AND sent.sent_at IS NOT NULL AND sent.sent_at <= ?)", params: [t, B, conversationId, role, meta?.followUpConsentResponse === true ? 1 : 0, B, conversationId, t] },
          { sql: "UPDATE follow_up_consents SET revoked_at = ? WHERE business_id = ? AND lead_id = (SELECT lead_id FROM conversations WHERE id = ? AND business_id = ?) AND revoked_at IS NULL AND ? = 'customer' AND ? = 0 AND EXISTS (SELECT 1 FROM follow_up_jobs sent WHERE sent.business_id = ? AND sent.conversation_id = ? AND sent.status IN ('sent','delivered') AND sent.sent_at IS NOT NULL AND sent.sent_at <= ?)", params: [t, B, conversationId, B, role, meta?.followUpConsentResponse === true ? 1 : 0, B, conversationId, t] },
          { sql: "UPDATE follow_up_consents SET revoked_at = ? WHERE business_id = ? AND lead_id = (SELECT lead_id FROM conversations WHERE id = ? AND business_id = ?) AND revoked_at IS NULL AND ? = 'customer' AND lower(trim(?)) IN ('stop','unsubscribe','end','quit','cancel','opt out','opt-out')", params: [t, B, conversationId, B, role, String(content)] },
          { sql: "INSERT INTO audit_log (id,business_id,actor,action,target,detail,created_at) SELECT ?,?,?,?,c.lead_id,?,? FROM conversations c WHERE c.id=? AND c.business_id=? AND ?='customer' AND lower(trim(?)) IN ('stop','unsubscribe','end','quit','cancel','opt out','opt-out') AND c.lead_id IS NOT NULL", params: [newId("aud"), B, "customer", "follow_up_opt_out", json({ source: "customer_message" }), t, conversationId, B, role, String(content)] },
          { sql: "UPDATE follow_up_jobs SET status='cancelled', updated_at=? WHERE business_id=? AND conversation_id=? AND status='queued' AND ?='customer' AND lower(trim(?)) IN ('stop','unsubscribe','end','quit','cancel','opt out','opt-out')", params: [t, B, conversationId, role, String(content)] },
        ]);
        return { id };
      });
    },
    async messages(conversationId, limit = 50) {
      return guard(async () => db.all(
        "SELECT id, role, content, created_at FROM messages WHERE business_id = ? AND conversation_id = ? ORDER BY created_at, rowid LIMIT ?",
        [B, conversationId, Math.min(Math.max(1, limit | 0), 200)]));
    },
  };

  const leads = {
    // Look for a recent lead from the same person (same normalized phone OR email).
    async findDuplicate({ phone, email, withinDays = 30 }) {
      if (!phone && !email) return null;
      return guard(async () => {
        const since = new Date(Date.now() - withinDays * 86400000).toISOString();
        const clauses = [], params = [B, since];
        if (phone) { clauses.push("phone = ?"); params.push(phone); }
        if (email) { clauses.push("email = ?"); params.push(email); }
        const r = await db.first(
          `SELECT id, conversation_id, created_at FROM leads WHERE business_id = ? AND created_at >= ? AND (${clauses.join(" OR ")}) ORDER BY created_at DESC LIMIT 1`, params);
        return r ? { id: r.id, conversationId: r.conversation_id } : null;
      });
    },

    // Insert + link + event + audit in ONE transaction, then READ THE ROW BACK.
    // Only a successful readback that matches returns { saved: true }.
    async create(conversationId, lead) {
      return guard(async () => {
        const id = newId("led"), t = nowIso();
        await db.batch([
          {
            sql: `INSERT INTO leads (id, business_id, conversation_id, name, phone, email, zip, address_line1, address_line2, city, state, issue_category, issue_text, urgency,
                  preferred_contact, preferred_time, emergency, emergency_categories, zip_in_verified_area, summary, created_at, updated_at)
                  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            params: [id, B, conversationId, lead.name ?? null, lead.phone ?? null, lead.email ?? null, lead.zip ?? null,
              lead.addressLine1 ?? null, lead.addressLine2 ?? null, lead.city ?? null, lead.state ?? null,
              lead.issueCategory ?? null, lead.issueText ?? null, lead.urgency ?? null, lead.preferredContact ?? null,
              lead.preferredTime ?? null, lead.emergency ? 1 : 0, json(lead.emergencyCategories ?? []),
              lead.zipInVerifiedArea ? "yes" : "unconfirmed", lead.summary ?? "", t, t],
          },
          { sql: "UPDATE conversations SET lead_id = ?, updated_at = ? WHERE id = ? AND business_id = ?", params: [id, t, conversationId, B] },
          { sql: "INSERT INTO lead_events (id, business_id, lead_id, type, detail, created_at) VALUES (?,?,?,?,?,?)", params: [newId("evt"), B, id, "created", "{}", t] },
          audit("lead_created", id, { fields: Object.keys(lead) }),
        ]);
        const back = await db.first("SELECT id, phone, email, name, address_line1, address_line2, city, state, preferred_contact, preferred_time FROM leads WHERE id = ? AND business_id = ?", [id, B]);
        if (!back || back.id !== id || (lead.phone ?? null) !== back.phone || (lead.email ?? null) !== back.email
          || (lead.addressLine1 ?? null) !== back.address_line1 || (lead.addressLine2 ?? null) !== back.address_line2
          || (lead.city ?? null) !== back.city || (lead.state ?? null) !== back.state
          || (lead.preferredContact ?? null) !== back.preferred_contact || (lead.preferredTime ?? null) !== back.preferred_time) {
          throw new DbError("not_persisted", "lead readback did not match what was written");
        }
        return { saved: true, id };
      });
    },

    async mergeDuplicate(existingLeadId, conversationId, { note } = {}) {
      return guard(async () => {
        const t = nowIso();
        const res = await db.batch([
          { sql: "UPDATE leads SET duplicate_count = duplicate_count + 1, updated_at = ? WHERE id = ? AND business_id = ?", params: [t, existingLeadId, B] },
          { sql: "INSERT INTO lead_events (id, business_id, lead_id, type, detail, created_at) VALUES (?,?,?,?,?,?)", params: [newId("evt"), B, existingLeadId, "merged_duplicate", json({ conversationId, note: note ?? null }), t] },
          audit("lead_duplicate_merged", existingLeadId, { conversationId }),
        ]);
        if (res[0].changes !== 1) throw new DbError("not_found", "existing lead not found for this business");
        return { merged: true, id: existingLeadId };
      });
    },

    async get(id) {
      return guard(async () => {
        const r = await db.first("SELECT * FROM leads WHERE id = ? AND business_id = ?", [id, B]);
        return r && shapeLead(r);
      });
    },
    // The one lead of a conversation (UNIQUE(business_id, conversation_id) guarantees at most one).
    async getByConversation(conversationId) {
      return guard(async () => {
        const r = await db.first("SELECT * FROM leads WHERE business_id = ? AND conversation_id = ?", [B, conversationId]);
        return r && shapeLead(r);
      });
    },
    /**
     * Safely change a lead the engine already saved (an incomplete emergency lead that gets completed, or an
     * emergency reported on a lead that already existed). Rules:
     *  - tenant scoped; unknown/other-business lead => not_found, nothing written;
     *  - only the listed customer-detail fields can change; status/duplicate_count/ids/created_at never;
     *  - a field is written only when it differs; no change => no write, no event;
     *  - the problem text is never blanked; emergency can only be turned ON, categories are only added;
     *  - one transaction (update + lead_event + audit), then a read-back; mismatch => not_persisted.
     * Returns { changed: [...fields], contactAdded, emergencyAdded }.
     */
    async update(id, patch = {}) {
      if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new DbError("invalid_data", "patch must be an object");
      // Text is stored well-formed (a lone UTF-16 half would be silently rewritten by the database and fail the read-back).
      patch = Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, typeof v === "string" ? v.toWellFormed() : v]));
      // Defence in depth: the engine validates first, but this repository never trusts its caller's types or sizes.
      const CAPS = { name: 100, phone: 20, email: 254, zip: 10, addressLine1: 160, addressLine2: 100, city: 100, state: 2, preferredContact: 16, preferredTime: 32, issueText: 2000, summary: 2000 };
      for (const [k, max] of Object.entries(CAPS)) {
        const v = patch[k];
        if (v !== undefined && v !== null && (typeof v !== "string" || v.length > max)) throw new DbError("invalid_data", `invalid ${k}`);
      }
      for (const k of ["name", "phone", "email", "zip", "addressLine1", "addressLine2", "city", "state"]) if (typeof patch[k] === "string" && /[\u0000-\u001f\u007f]/.test(patch[k])) throw new DbError("invalid_data", `invalid ${k}`);
      if (typeof patch.email === "string" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(patch.email)) throw new DbError("invalid_data", "invalid email");
      if (patch.state !== undefined && patch.state !== null && !/^[A-Z]{2}$/.test(patch.state)) throw new DbError("invalid_data", "invalid state");
      if (patch.preferredContact !== undefined && patch.preferredContact !== null && !["phone", "text", "email"].includes(patch.preferredContact)) throw new DbError("invalid_data", "invalid preferredContact");
      if (patch.preferredTime !== undefined && patch.preferredTime !== null && !["morning", "afternoon", "evening", "weekend", "weekday", "weekdays", "after work", "before work"].includes(patch.preferredTime)) throw new DbError("invalid_data", "invalid preferredTime");
      if (patch.urgency !== undefined && patch.urgency !== null && !["now", "can_wait"].includes(patch.urgency)) throw new DbError("invalid_data", "invalid urgency");
      if (patch.emergencyCategories !== undefined && (!Array.isArray(patch.emergencyCategories) || patch.emergencyCategories.length > 20 || patch.emergencyCategories.some((c) => typeof c !== "string" || !/^[a-z][a-z0-9_]{0,59}$/.test(c)))) throw new DbError("invalid_data", "invalid emergencyCategories");
      return guard(async () => {
        // Optimistic concurrency: every write is conditional on the columns still holding what we read ("compare and
        // set"). If another request changed the lead in between, nothing is written and we re-read and try again, so
        // two parallel requests can never silently overwrite each other's categories or lose a previous value.
        for (let attempt = 0; attempt < 5; attempt++) {
          const cur = await db.first("SELECT * FROM leads WHERE id = ? AND business_id = ?", [id, B]);
          if (!cur) throw new DbError("not_found", "lead not found for this business");
          const sets = [], params = [], changed = [], expect = {}, previous = {};
          const setCol = (col, val) => {
            if (val === cur[col]) return;
            sets.push(`${col} = ?`); params.push(val); changed.push(col); expect[col] = val;
            if (["name", "phone", "email", "zip", "address_line1", "address_line2", "city", "state"].includes(col) && cur[col] != null) previous[col] = cur[col]; // an overwritten customer detail is never lost silently
          };
          for (const col of ["name", "phone", "email", "zip", "addressLine1", "addressLine2", "city", "state", "urgency", "preferredContact", "preferredTime"]) if (patch[col] !== undefined) setCol(({ addressLine1: "address_line1", addressLine2: "address_line2", city: "city", state: "state", preferredContact: "preferred_contact", preferredTime: "preferred_time" })[col] ?? col, patch[col]);
          if (typeof patch.issueText === "string" && patch.issueText.trim()) setCol("issue_text", patch.issueText);
          if (typeof patch.summary === "string") setCol("summary", patch.summary);
          if ("zipInVerifiedArea" in patch) setCol("zip_in_verified_area", patch.zipInVerifiedArea ? "yes" : "unconfirmed");
          if (patch.emergency) setCol("emergency", 1);
          let mergedCats = null;
          if (Array.isArray(patch.emergencyCategories) && patch.emergencyCategories.length) {
            const before = parse(cur.emergency_categories, []);
            const merged = [...new Set([...before, ...patch.emergencyCategories])];
            if (merged.length !== before.length) { mergedCats = merged; sets.push("emergency_categories = ?"); params.push(json(merged)); changed.push("emergency_categories"); }
          }
          const had = !!(cur.phone || cur.email);
          const willPhone = patch.phone !== undefined ? patch.phone : cur.phone, willEmail = patch.email !== undefined ? patch.email : cur.email;
          const contactChanged = had && changed.some((c) => c === "phone" || c === "email") && ("phone" in previous || "email" in previous);
          const result = { changed, contactAdded: !had && !!(willPhone || willEmail), contactChanged, emergencyAdded: !!patch.emergency && !cur.emergency };
          if (!changed.length) return result;
          const t = nowIso(), evtId = newId("evt");
          const cas = changed.map((c) => `${c} IS ?`).join(" AND ");
          const au = audit("lead_updated", id, { fields: changed });
          const res = await db.batch([
            { sql: `UPDATE leads SET ${sets.join(", ")}, updated_at = ? WHERE id = ? AND business_id = ? AND ${cas}`, params: [...params, t, id, B, ...changed.map((c) => cur[c])] },
            // The history row and audit row exist only if the UPDATE above really changed the lead.
            { sql: "INSERT INTO lead_events (id, business_id, lead_id, type, detail, created_at) SELECT ?,?,?,?,?,? WHERE changes() > 0", params: [evtId, B, id, "updated", json({ fields: changed, ...(Object.keys(previous).length ? { previous } : {}), ...(changed.some((c) => c === "phone" || c === "email") ? { hadContact: had } : {}) }), t] },
            { sql: au.sql.replace("VALUES (?,?,?,?,?,?,?)", "SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM lead_events WHERE id = ?)"), params: [...au.params, evtId] },
          ]);
          if (!res[0] || res[0].changes < 1) continue; // someone else got there first: re-read and recompute
          // Read back EVERY column that was written; any mismatch means the write did not take (unless a LATER update by
          // another request has since changed the same column, which leaves its own newer history row).
          const back = await db.first("SELECT * FROM leads WHERE id = ? AND business_id = ?", [id, B]);
          const mismatch = !back || Object.entries(expect).some(([c, v]) => back[c] !== v) || (mergedCats && !mergedCats.every((c) => parse(back.emergency_categories, []).includes(c)));
          if (mismatch) {
            const later = back ? await db.first("SELECT COUNT(*) AS n FROM lead_events WHERE business_id = ? AND lead_id = ? AND type = 'updated' AND id != ? AND created_at >= ?", [B, id, evtId, t]) : null;
            if (!later || !(later.n > 0)) throw new DbError("not_persisted", "lead readback did not match what was written");
          }
          return result;
        }
        throw new DbError("not_persisted", "lead kept changing under concurrent updates");
      });
    },

    async list({ limit = 50 } = {}) {
      return guard(async () => (await db.all(
        `SELECT id, name, phone, email, zip, address_line1, address_line2, city, state, issue_category, urgency, emergency, status, duplicate_count, created_at, ${CONTACT_MISSING} FROM leads WHERE business_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?`,
        [B, Math.min(Math.max(1, limit | 0), 200)])).map((r) => ({ ...r, contact_missing: !!r.contact_missing })));
    },
    async count() {
      return guard(async () => (await db.first("SELECT COUNT(*) AS n FROM leads WHERE business_id = ?", [B])).n);
    },
  };

  const knowledge = {
    async get() {
      return guard(async () => {
        const r = await db.first("SELECT document, version FROM knowledge_bases WHERE business_id = ?", [B]);
        return r && { document: parse(r.document, null), version: r.version };
      });
    },
    async set(document) {
      return guard(async () => {
        const t = nowIso();
        await db.batch([
          { sql: `INSERT INTO knowledge_bases (business_id, document, version, updated_at) VALUES (?,?,1,?)
                  ON CONFLICT(business_id) DO UPDATE SET document = excluded.document, version = version + 1, updated_at = excluded.updated_at`, params: [B, json(document), t] },
          audit("knowledge_updated", B),
        ]);
      });
    },
  };

  const profile = async () => guard(async () => {
    const r = await db.first("SELECT id, name, industry FROM businesses WHERE id = ?", [B]);
    return r ?? null;
  });

  // Usage periods are canonical UTC calendar dates; reject impossible dates consistently on writes and reads.
  const validUsagePeriod = (s) => typeof s === "string"
    && /^\d{4}-\d{2}-\d{2}$/.test(s)
    && Number.isFinite(Date.parse(s + "T00:00:00.000Z"))
    && new Date(s + "T00:00:00.000Z").toISOString().slice(0, 10) === s;

  // Entitlements and usage are always resolved through this tenant-bound handle.
  const entitlements = Object.freeze({
    async resolve(featureKey) {
      if (typeof featureKey !== "string" || !/^[a-z][a-z0-9_.-]{0,99}$/.test(featureKey)) return { allowed: false, value: null, source: "invalid" };
      // Emergency safety and handoff cannot be disabled by an inactive plan,
      // a missing entitlement row, or a business-level override.
      const safety = resolveAlwaysOnFeature(featureKey);
      if (safety) return safety;
      return guard(async () => {
        const row = await db.first(
          "SELECT s.status, pe.value_json FROM business_subscriptions s LEFT JOIN plan_entitlements pe ON pe.plan_id = s.plan_id AND pe.feature_key = ? JOIN plans p ON p.id = s.plan_id AND p.active = 1 WHERE s.business_id = ?",
          [featureKey, B]);
        // An override can customize an entitled account, but it cannot resurrect
        // a missing/cancelled subscription or an inactive plan.
        if (!row || !["trial", "active"].includes(row.status)) {
          return { allowed: false, value: null, source: "default_deny" };
        }
        const override = await db.first("SELECT value_json FROM business_entitlement_overrides WHERE business_id = ? AND feature_key = ?", [B, featureKey]);
        if (override) {
          const value = parse(override.value_json, null);
          return { allowed: isEntitlementEnabled(value), value, source: "business_override" };
        }
        if (row.value_json == null) return { allowed: false, value: null, source: "default_deny" };
        const value = parse(row.value_json, null);
        return { allowed: isEntitlementEnabled(value), value, source: "plan" };
      });
    },
    usageEventStatementAfterChange(metricKey, periodStart, amount, eventId, createdAt = nowIso()) {
      if (typeof metricKey !== "string" || !/^[a-z][a-z0-9_.-]{0,99}$/.test(metricKey)) throw new DbError("invalid_data", "invalid usage metric");
      if (!validUsagePeriod(periodStart)) throw new DbError("invalid_data", "invalid usage period");
      if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1000000) throw new DbError("invalid_data", "invalid usage amount");
      if (typeof eventId !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(eventId)) throw new DbError("invalid_data", "a stable usage event id is required");
      if (typeof createdAt !== "string" || !Number.isFinite(Date.parse(createdAt))) throw new DbError("invalid_data", "invalid usage event timestamp");
      // Must be the statement immediately after a successful compare-and-set in db.batch().
      return {
        sql: "INSERT OR IGNORE INTO usage_events (business_id, event_id, metric_key, period_start, amount, created_at) SELECT ?,?,?,?,?,? WHERE changes() = 1",
        params: [B, eventId, metricKey, periodStart, amount, createdAt],
      };
    },
    async recordUsage(metricKey, periodStart, amount = 1, eventId) {
      if (typeof metricKey !== "string" || !/^[a-z][a-z0-9_.-]{0,99}$/.test(metricKey)) throw new DbError("invalid_data", "invalid usage metric");
      if (!validUsagePeriod(periodStart)) throw new DbError("invalid_data", "invalid usage period");
      if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1000000) throw new DbError("invalid_data", "invalid usage amount");
      if (typeof eventId !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(eventId)) throw new DbError("invalid_data", "a stable usage event id is required");
      return guard(async () => {
        const t = nowIso();
        // The insert and its trigger are one atomic SQLite operation. Replays with the same event id cannot increment twice.
        const inserted = await db.run(
          "INSERT OR IGNORE INTO usage_events (business_id, event_id, metric_key, period_start, amount, created_at) VALUES (?,?,?,?,?,?)",
          [B, eventId, metricKey, periodStart, amount, t]);
        const event = await db.first(
          "SELECT metric_key, period_start, amount FROM usage_events WHERE business_id = ? AND event_id = ?",
          [B, eventId]);
        if (!event) throw new DbError("not_persisted", "usage event was not persisted");
        if (event.metric_key !== metricKey || event.period_start !== periodStart || event.amount !== amount) {
          throw new DbError("idempotency_conflict", "usage event id was reused with different values");
        }
        const row = await db.first("SELECT count FROM usage_counters WHERE business_id = ? AND metric_key = ? AND period_start = ?", [B, metricKey, periodStart]);
        if (!row) throw new DbError("not_persisted", "usage counter was not persisted");
        return { metricKey, periodStart, count: row.count, duplicate: inserted.changes === 0 };
      });
    },
    async usage(metricKey, periodStart) {
      if (typeof metricKey !== "string" || !/^[a-z][a-z0-9_.-]{0,99}$/.test(metricKey)) throw new DbError("invalid_data", "invalid usage metric");
      if (!validUsagePeriod(periodStart)) throw new DbError("invalid_data", "invalid usage period");
      return guard(async () => {
        const row = await db.first("SELECT count FROM usage_counters WHERE business_id = ? AND metric_key = ? AND period_start = ?", [B, metricKey, periodStart]);
        return row?.count ?? 0;
      });
    },
  });

  const subscription = Object.freeze({
    // Only a payment-confirmed active subscription enables the website receptionist.
    // Trials, paused/cancelled accounts, missing subscriptions, inactive plans, and
    // expired periods fail closed. A trusted payment integration must update this row.
    async receptionistAccess(at = nowIso()) {
      if (typeof at !== "string" || !Number.isFinite(Date.parse(at))) {
        return { allowed: false, reason: "invalid_time" };
      }
      return guard(async () => {
        const row = await db.first(
          "SELECT s.status, s.period_start, s.period_end, p.active AS plan_active FROM business_subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.business_id = ?",
          [B]);
        if (!row) return { allowed: false, reason: "no_subscription" };
        if (row.status !== "active") return { allowed: false, reason: "subscription_not_active" };
        if (row.plan_active !== 1) return { allowed: false, reason: "plan_inactive" };
        const instant = Date.parse(at);
        // A paid monthly subscription must have a concrete, valid billing window.
        // Missing dates are never treated as an indefinite paid entitlement.
        if (!row.period_start || !row.period_end
          || !Number.isFinite(Date.parse(row.period_start))
          || !Number.isFinite(Date.parse(row.period_end))
          || Date.parse(row.period_end) <= Date.parse(row.period_start)) {
          return { allowed: false, reason: "billing_period_missing_or_invalid" };
        }
        if (instant < Date.parse(row.period_start)) return { allowed: false, reason: "period_not_started" };
        if (instant >= Date.parse(row.period_end)) return { allowed: false, reason: "period_expired" };
        return { allowed: true, reason: "paid_active" };
      });
    },
  });

  const notifications = notificationsRepo(db, B, leads, async (at) => {
    const paid = await subscription.receptionistAccess(at);
    if (!paid.allowed) return { allowed: false, value: null };
    return entitlements.resolve("staff_routing");
  });
  const followUps = followUpsRepo(db, B, subscription.receptionistAccess, entitlements.resolve);
  return Object.freeze({ businessId: B, profile, conversations: Object.freeze(conversations), leads: Object.freeze(leads), knowledge: Object.freeze(knowledge), entitlements, subscription, notifications, followUps, members: membersRepo(db, B), contactVerify: contactVerifyRepo(db, B), dashboard: dashboardRepo(db, B) });
}
