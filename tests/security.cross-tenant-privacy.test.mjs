import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld } from "./dashboard.test.mjs";

test("cross-tenant privacy export and retention execution are denied without side effects", async () => {
  const w = await makeWorld();
  const ownerA = await w.signup("privacy-owner-a@acme.example", "Acme Plumbing");
  const ownerB = await w.signup("privacy-owner-b@other.example", "Other Plumbing");
  const lead = await w.seedLead(ownerA.bizId, {
    name: "Tenant A Customer",
    email: "tenant-a-customer@example.test",
    phone: "+12125550123",
    issue: "Private Tenant A plumbing issue",
  });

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

  const ownerAStillHasLead = await w.api(ownerA).get(`/leads/${lead.leadId}`);
  assert.equal(ownerAStillHasLead.status, 200);
  assert.equal(ownerAStillHasLead.data.lead.email, "tenant-a-customer@example.test");
});
