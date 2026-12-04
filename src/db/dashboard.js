// Read/write queries behind the business dashboard. Tenant-scoped like everything in forBusiness():
// every statement binds business_id. Callers authorize the user first (src/dashboard/authz.js).
import { DbError } from "./errors.js";
import { nowIso, newId, json, parse, guard, CONTACT_MISSING } from "./util.js";

export const LEAD_STATUSES = ["new", "contacted", "won", "lost", "spam"];
const like = (q) => `%${String(q).replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
const clamp = (n, lo, hi, d) => (Number.isFinite(Number(n)) ? Math.min(Math.max(lo, Math.trunc(Number(n))), hi) : d);

export function dashboardRepo(db, B) {
  const audit = (actor, action, target, detail = {}) => ({
    sql: "INSERT INTO audit_log (id, business_id, actor, action, target, detail, created_at) VALUES (?,?,?,?,?,?,?)",
    params: [newId("aud"), B, actor, action, target ?? null, json(detail), nowIso()],
  });
  const leadCols = `id, name, phone, email, zip, address_line1, address_line2, city, state, issue_category, issue_text, urgency, preferred_contact, preferred_time, emergency, status, duplicate_count, zip_in_verified_area, summary, created_at, updated_at, ${CONTACT_MISSING}`;

  return Object.freeze({
    /** Counts (never stores) an emergency message that could not be saved. One row per business per hour, capped. */
    async recordEmergencyRejection(nowMs) {
      const hour = new Date(Math.floor(nowMs / 3600000) * 3600000).toISOString();
      return guard(() => db.run("INSERT INTO emergency_rejections (business_id, hour, n) VALUES (?, ?, 1) ON CONFLICT (business_id, hour) DO UPDATE SET n = n + 1 WHERE business_id = ? AND n < 1000", [B, hour, B]));
    },
    async recentEmergencyRejections(nowMs, windowMs = 24 * 3600000) {
      return guard(async () => (await db.first("SELECT COALESCE(SUM(n), 0) n FROM emergency_rejections WHERE business_id = ? AND hour >= ?", [B, new Date(Math.floor((nowMs - windowMs) / 3600000) * 3600000).toISOString()])).n);
    },
    async overview() {
      return guard(async () => {
        const one = async (sql, p = []) => (await db.first(sql, [B, ...p])).n;
        return {
          leadsTotal: await one("SELECT COUNT(*) n FROM leads WHERE business_id = ?"),
          leadsNew: await one("SELECT COUNT(*) n FROM leads WHERE business_id = ? AND status = 'new'"),
          urgentOpen: await one("SELECT COUNT(*) n FROM leads WHERE business_id = ? AND emergency = 1 AND status = 'new'"),
          incompleteEmergency: await one("SELECT COUNT(*) n FROM leads WHERE business_id = ? AND emergency = 1 AND status = 'new' AND phone IS NULL AND email IS NULL"),
          conversationsTotal: await one("SELECT COUNT(*) n FROM conversations WHERE business_id = ?"),
          handoffsOpen: await one("SELECT COUNT(*) n FROM conversations WHERE business_id = ? AND status = 'needs_human'"),
        };
      });
    },
    async searchLeads({ status, urgent, incomplete, q, limit = 25, offset = 0, contactHidden = false } = {}) {
      return guard(async () => {
        const where = ["business_id = ?"], p = [B];
        if (status !== undefined && status !== null && status !== "") { if (!LEAD_STATUSES.includes(status)) throw new DbError("invalid_data", "unknown status"); where.push("status = ?"); p.push(status); }
        if (urgent === true || urgent === "1" || urgent === "true") where.push("emergency = 1");
        if (incomplete === true || incomplete === "1" || incomplete === "true") where.push("phone IS NULL AND email IS NULL");
        if (typeof q === "string" && q.trim()) {
          const term = q.trim().slice(0, 60), l = like(term);
          if (contactHidden) {
            // The caller may not see phone/email, which customers also type into free text. Searching that text (even by
            // letters) lets them confirm or rebuild a hidden value piece by piece through the result count, so they
            // can search name and ZIP only.
            where.push("(name LIKE ? ESCAPE '\\' OR zip LIKE ? ESCAPE '\\')"); p.push(l, l);
          } else { where.push("(name LIKE ? ESCAPE '\\' OR issue_text LIKE ? ESCAPE '\\' OR zip LIKE ? ESCAPE '\\' OR address_line1 LIKE ? ESCAPE '\\' OR city LIKE ? ESCAPE '\\')"); p.push(l, l, l, l, l); }
        }
        const lim = clamp(limit, 1, 100, 25), off = clamp(offset, 0, 100000, 0);
        const rows = await db.all(`SELECT ${leadCols} FROM leads WHERE ${where.join(" AND ")} ORDER BY emergency DESC, created_at DESC, rowid DESC LIMIT ? OFFSET ?`, [...p, lim, off]);
        const total = (await db.first(`SELECT COUNT(*) n FROM leads WHERE ${where.join(" AND ")}`, p)).n;
        return { rows: rows.map((r) => ({ ...r, emergency: !!r.emergency, contact_missing: !!r.contact_missing })), total };
      });
    },
    async exportLeads(limit = 5000) {
      return guard(async () => (await db.all(`SELECT ${leadCols} FROM leads WHERE business_id = ? ORDER BY created_at, rowid LIMIT ?`, [B, clamp(limit, 1, 5000, 5000)])).map((r) => ({ ...r, emergency: !!r.emergency, contact_missing: !!r.contact_missing })));
    },
    async leadDetail(id) {
      return guard(async () => {
        const r = await db.first(`SELECT ${leadCols}, conversation_id, emergency_categories FROM leads WHERE id = ? AND business_id = ?`, [id, B]);
        if (!r) return null;
        const events = await db.all("SELECT type, detail, created_at FROM lead_events WHERE business_id = ? AND lead_id = ? ORDER BY created_at, rowid LIMIT 100", [B, id]);
        return { ...r, emergency: !!r.emergency, contact_missing: !!r.contact_missing, emergency_categories: parse(r.emergency_categories, []), events: events.map((e) => ({ type: e.type, detail: parse(e.detail, {}), created_at: e.created_at })) };
      });
    },
    async setLeadStatus(actorId, id, status) {
      if (!LEAD_STATUSES.includes(status)) throw new DbError("invalid_data", "unknown status");
      return guard(async () => {
        const cur = await db.first("SELECT status FROM leads WHERE id = ? AND business_id = ?", [id, B]);
        if (!cur) throw new DbError("not_found", "lead not found for this business");
        const t = nowIso();
        const r = await db.batch([
          { sql: "UPDATE leads SET status = ?, updated_at = ? WHERE id = ? AND business_id = ?", params: [status, t, id, B] },
          { sql: "INSERT INTO lead_events (id, business_id, lead_id, type, detail, created_at) VALUES (?,?,?,?,?,?)", params: [newId("evt"), B, id, "status_changed", json({ from: cur.status, to: status, by: actorId }), t] },
          audit(actorId, "lead_status_changed", id, { from: cur.status, to: status }),
        ]);
        if (r[0].changes !== 1) throw new DbError("not_found", "lead not found for this business");
        return { from: cur.status, to: status };
      });
    },
    /** Permanently erases the lead AND its conversation and messages (cascade). The audit row keeps ids only. */
    async deleteLead(actorId, id) {
      return guard(async () => {
        const l = await db.first("SELECT conversation_id, emergency, phone, email FROM leads WHERE id = ? AND business_id = ?", [id, B]);
        if (!l) throw new DbError("not_found", "lead not found for this business");
        // Deleting a lead also deletes its conversation, messages, history AND its alerts. The audit row is the only trace,
        // so it records (without any customer detail) what was lost: whether it was an emergency, whether the customer could be
        // reached, and how many alerts had not yet been accepted by a provider.
        const unsent = await db.first("SELECT COUNT(*) AS n FROM notifications WHERE lead_id = ? AND business_id = ? AND status NOT IN ('sent','delivered')", [id, B]);
        await db.batch([
          { sql: "DELETE FROM conversations WHERE id = ? AND business_id = ?", params: [l.conversation_id, B] },
          audit(actorId, "lead_deleted", id, { conversationId: l.conversation_id, emergency: !!l.emergency, hadContact: !!(l.phone || l.email), alertsNotYetSent: unsent?.n ?? 0 }),
        ]);
      });
    },
    async updateBusinessName(actorId, name) {
      return guard(async () => {
        const r = await db.batch([
          { sql: "UPDATE businesses SET name = ? WHERE id = ?", params: [name, B] },
          audit(actorId, "business_name_changed", B),
        ]);
        if (r[0].changes !== 1) throw new DbError("not_found", "business not found");
      });
    },
    async recordExport(actorId, count) { return guard(() => db.batch([audit(actorId, "leads_exported", null, { count })])); },
    async listConversations({ status, urgent, limit = 25, offset = 0 } = {}) {
      return guard(async () => {
        const where = ["business_id = ?"], p = [B];
        if (status) { if (!["open", "needs_human", "closed", "limited"].includes(status)) throw new DbError("invalid_data", "unknown status"); where.push("status = ?"); p.push(status); }
        if (urgent === true || urgent === "1" || urgent === "true") where.push("urgent = 1");
        const rows = await db.all(`SELECT id, status, urgent, lead_id, message_count, created_at, updated_at FROM conversations WHERE ${where.join(" AND ")} ORDER BY updated_at DESC, rowid DESC LIMIT ? OFFSET ?`, [...p, clamp(limit, 1, 100, 25), clamp(offset, 0, 100000, 0)]);
        return rows.map((r) => ({ ...r, urgent: !!r.urgent }));
      });
    },
    async conversationDetail(id) {
      return guard(async () => {
        const c = await db.first("SELECT id, status, urgent, lead_id, message_count, created_at, updated_at FROM conversations WHERE id = ? AND business_id = ?", [id, B]);
        if (!c) return null;
        const messages = await db.all("SELECT id, role, content, created_at FROM messages WHERE business_id = ? AND conversation_id = ? ORDER BY created_at, rowid LIMIT 200", [B, id]);
        return { ...c, urgent: !!c.urgent, messages };
      });
    },
    /** Handoff requests = notifications of kind human_requested, plus conversations awaiting a human. */
    async handoffs(limit = 50) {
      return guard(async () => {
        const rows = await db.all(
          `SELECT c.id AS conversation_id, c.lead_id, c.urgent, c.updated_at, l.name, l.phone, l.email, l.address_line1, l.address_line2, l.city, l.state, l.zip, l.issue_text, l.status AS lead_status
             FROM conversations c LEFT JOIN leads l ON l.id = c.lead_id AND l.business_id = c.business_id
            WHERE c.business_id = ? AND c.status = 'needs_human' ORDER BY c.urgent DESC, c.updated_at DESC LIMIT ?`, [B, clamp(limit, 1, 100, 50)]);
        return rows.map((r) => ({ ...r, urgent: !!r.urgent }));
      });
    },
    async exportPrivacyBundle() {
      return guard(async () => {
        const leads = await db.all("SELECT * FROM leads WHERE business_id = ? ORDER BY created_at", [B]);
        const conversations = await db.all("SELECT id, status, state, urgent, lead_id, message_count, created_at, updated_at FROM conversations WHERE business_id = ? ORDER BY created_at", [B]);
        const messages = await db.all("SELECT id, conversation_id, role, content, meta, created_at FROM messages WHERE business_id = ? ORDER BY created_at", [B]);
        const events = await db.all("SELECT id, lead_id, type, detail, created_at FROM lead_events WHERE business_id = ? ORDER BY created_at", [B]);
        const notifications = await db.all("SELECT id, lead_id, kind, priority, channel, recipient, status, attempts, created_at, updated_at FROM notifications WHERE business_id = ? ORDER BY created_at", [B]);
        const requestDedup = await db.all("SELECT request_key, conversation_id, status, response_json, created_at FROM chat_request_dedup WHERE business_id = ? ORDER BY created_at", [B]);
        return { leads, conversations, messages, events, notifications, requestDedup };
      });
    },
    /** Removes stored idempotency replies older than the cutoff (they hold customer-visible reply text). */
    async purgeRequestLedger(cutoffIso) {
      return guard(async () => {
        const r = await db.run("DELETE FROM chat_request_dedup WHERE business_id = ? AND created_at < ?", [B, cutoffIso]);
        await db.run("DELETE FROM emergency_rejections WHERE business_id = ? AND hour < ?", [B, new Date(Date.parse(cutoffIso) - 6 * 24 * 3600000).toISOString()]);
        return { purged: r.changes ?? 0 };
      });
    },
    async expireCustomerData(actorId, cutoffIso, limit = 100) {
      return guard(async () => {
        const safeLimit = clamp(limit, 1, 250, 100);
        const ids = await db.all(`SELECT c.id FROM conversations c WHERE c.business_id = ? AND (SELECT MAX(m.created_at) FROM messages m WHERE m.business_id = c.business_id AND m.conversation_id = c.id AND m.role = 'customer') IS NOT NULL AND (SELECT MAX(m.created_at) FROM messages m WHERE m.business_id = c.business_id AND m.conversation_id = c.id AND m.role = 'customer') < ? ORDER BY c.created_at LIMIT ?`, [B, cutoffIso, safeLimit]);
        if (ids.length) {
          const t = nowIso();
          const statements = ids.flatMap((row) => [
            { sql: "DELETE FROM conversations WHERE id = ? AND business_id = ?", params: [row.id, B] },
            { sql: "INSERT INTO audit_log (id, business_id, actor, action, target, detail, created_at) VALUES (?,?,?,?,?,?,?)", params: [newId("aud"), B, actorId, "retention_expired", row.id, json({ policy: "12_months" }), t] },
          ]);
          // Atomic bounded batch: a failure cannot leave a conversation deleted without its audit event.
          await db.batch(statements);
        }
        return { deleted: ids.length, hasMore: ids.length === safeLimit };
      });
    },
    async analytics({ from, to } = {}) {
      const validDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s)
        && Number.isFinite(Date.parse(s + "T00:00:00.000Z"))
        && new Date(s + "T00:00:00.000Z").toISOString().slice(0, 10) === s;
      if (!validDate(from) || !validDate(to) || from > to) throw new DbError("invalid_data", "analytics requires a valid inclusive date range");
      const start = from + "T00:00:00.000Z";
      const end = new Date(Date.parse(to + "T00:00:00.000Z") + 86400000).toISOString();
      if (Date.parse(end) - Date.parse(start) > 366 * 86400000) throw new DbError("invalid_data", "analytics range cannot exceed 366 days");
      return guard(async () => {
        const totals = await db.first(
          "SELECT COUNT(*) AS sampleSize, SUM(CASE WHEN emergency = 1 THEN 1 ELSE 0 END) AS emergencyCount FROM leads WHERE business_id = ? AND created_at >= ? AND created_at < ?",
          [B, start, end]);
        const statuses = await db.all(
          "SELECT status, COUNT(*) AS count FROM leads WHERE business_id = ? AND created_at >= ? AND created_at < ? GROUP BY status ORDER BY status",
          [B, start, end]);
        const categories = await db.all(
          "SELECT COALESCE(issue_category, 'unspecified') AS category, COUNT(*) AS count FROM leads WHERE business_id = ? AND created_at >= ? AND created_at < ? GROUP BY COALESCE(issue_category, 'unspecified') ORDER BY count DESC, category",
          [B, start, end]);
        const daily = await db.all(
          "SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS leads FROM leads WHERE business_id = ? AND created_at >= ? AND created_at < ? GROUP BY substr(created_at, 1, 10) ORDER BY date",
          [B, start, end]);
        const outcomes = await db.first(
          "SELECT SUM(CASE WHEN status = 'won' THEN 1 ELSE 0 END) AS won, SUM(CASE WHEN status = 'lost' THEN 1 ELSE 0 END) AS lost, SUM(CASE WHEN status IN ('won','lost') THEN 1 ELSE 0 END) AS outcomeSampleSize FROM leads WHERE business_id = ? AND created_at >= ? AND created_at < ?",
          [B, start, end]);
        // Count recipient-level notification outcomes and consented follow-up
        // outcomes without exposing recipient addresses, message bodies, or IDs.
        const staffRoutingOutcomes = await db.all(
          "SELECT channel, status, COUNT(*) AS count FROM notifications WHERE business_id = ? AND created_at >= ? AND created_at < ? GROUP BY channel, status ORDER BY channel, status",
          [B, start, end]);
        const followUpOutcomes = await db.all(
          "SELECT channel, status, COUNT(*) AS count FROM follow_up_jobs WHERE business_id = ? AND created_at >= ? AND created_at < ? GROUP BY channel, status ORDER BY channel, status",
          [B, start, end]);
        return {
          range: { from, to, inclusive: true },
          sampleSize: totals.sampleSize ?? 0,
          emergencyCount: totals.emergencyCount ?? 0,
          statuses,
          categories,
          daily,
          outcomes: {
            won: outcomes.won ?? 0, lost: outcomes.lost ?? 0, sampleSize: outcomes.outcomeSampleSize ?? 0,
            staffRouting: staffRoutingOutcomes.map((r) => ({ channel: r.channel, status: r.status, count: r.count })),
            followUps: followUpOutcomes.map((r) => ({ channel: r.channel, status: r.status, count: r.count })),
          },
          methodology: "Counts are based on records created within the selected date range. Won/lost are owner-entered lead outcomes; staff-routing and follow-up outcomes count recipient-level delivery states. No revenue or job value is inferred."
        };
      });
    },
    async notificationHistory(limit = 50) {
      return guard(async () => db.all(
        `SELECT id, lead_id, kind, variant, priority, channel, status, attempts, last_error, simulated, created_at, sent_at
           FROM notifications WHERE business_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?`, [B, clamp(limit, 1, 200, 50)]));
    },
  });
}
