// Stage 6 final review: a business whose messages are only "sent, delivery unconfirmed" must not crowd out a business
// with real due work, and stale unconfirmed rows must not block confirmation checks for newer ones.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SqliteAdapter } from "../src/db/sqlite-adapter.js";
import { migrate } from "../src/db/migrate-node.js";
import { forBusiness, platformRepo } from "../src/db/tenant.js";

const T0 = "2026-11-18T12:00:00.000Z";
const at = (ms) => new Date(new Date(T0).getTime() + ms).toISOString();
const DAY = 86400000;

async function world() {
  const db = new SqliteAdapter(":memory:"); migrate(db);
  const p = platformRepo(db);
  const mk = async (id, n) => {
    await p.createBusiness({ id, name: id, industry: "plumbing", siteKey: `sk_${id}_0000000${n}`, origins: [`https://${id}.example`] });
    const T = forBusiness(db, id);
    await T.notifications.contacts.add({ channel: "email", address: `o@${id}.example`, verified: true });
    return T;
  };
  const queue = async (T, priority = "normal", now = T0) => {
    const c = await T.conversations.create();
    const l = await T.leads.create(c.id, { name: "Jane Doe", phone: "+15125550142", email: "j@example.com", zip: "62701", issueText: "leak", urgency: "can_wait" });
    await T.notifications.enqueueForLead({ leadId: l.id, conversationId: c.id, kind: "new_lead", priority, now });
    return l.id;
  };
  return { db, p, mk, queue };
}

test("a business with only old unconfirmed 'sent' rows does not take a slot ahead of a business with a queued alert", async () => {
  const w = await world();
  const A = await w.mk("aaa", 1), Z = await w.mk("zzz", 2);
  await w.queue(A, "normal", at(-10 * DAY));
  // simulate: A's notification was accepted by the provider 10 days ago and the provider never confirmed delivery
  await w.db.run("UPDATE notifications SET status = 'sent', provider_id = 'p', provider_message_id = 'm1', sent_at = ?, attempts = 1 WHERE business_id = 'aaa'", [at(-10 * DAY)]);
  await w.queue(Z, "emergency", at(-1000));
  const ids = await w.p.businessesWithDueNotifications(at(0), 1);
  assert.deepEqual(ids, ["zzz"], "real due work must come first, and stale 'sent' rows must not hog the limited slots");
});

test("unconfirmed rows older than the confirmation window are not polled forever", async () => {
  const w = await world();
  const A = await w.mk("aaa", 1);
  await w.queue(A, "normal", at(-10 * DAY));
  await w.db.run("UPDATE notifications SET status = 'sent', provider_id = 'p', provider_message_id = 'm1', sent_at = ?, attempts = 1 WHERE business_id = 'aaa'", [at(-10 * DAY)]);
  assert.deepEqual(await w.p.businessesWithDueNotifications(at(0), 10), [], "a 10-day-old unconfirmed row is no longer 'due'");
  assert.deepEqual(await A.notifications.awaitingConfirmation(20, at(0)), [], "and is not polled for delivery status");
});

test("a recent 'sent' row is still checked for delivery (the fix does not stop real confirmation)", async () => {
  const w = await world();
  const A = await w.mk("aaa", 1);
  await w.queue(A, "normal", at(-2 * 3600000));
  await w.db.run("UPDATE notifications SET status = 'sent', provider_id = 'p', provider_message_id = 'm1', sent_at = ?, attempts = 1 WHERE business_id = 'aaa'", [at(-3600000)]);
  assert.deepEqual(await w.p.businessesWithDueNotifications(at(0), 10), ["aaa"]);
  assert.equal((await A.notifications.awaitingConfirmation(20, at(0))).length, 1);
});
