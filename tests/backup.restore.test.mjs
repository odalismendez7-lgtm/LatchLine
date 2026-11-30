// Stage 8: an isolated local SQLite backup/restore drill with synthetic-only tenant fixtures.
// This is not a hosted D1 restore test and does not use customer data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SqliteAdapter } from "../src/db/sqlite-adapter.js";
import { migrate } from "../src/db/migrate-node.js";
import { forBusiness } from "../src/db/tenant.js";

test("isolated backup/restore preserves schema, integrity, and tenant boundaries", async () => {
  const dir = mkdtempSync(join(tmpdir(), "latchline-backup-restore-"));
  const sourcePath = join(dir, "source.sqlite");
  const backupPath = join(dir, "backup.sqlite");
  let source;
  let restored;
  try {
    source = new SqliteAdapter(sourcePath);
    const applied = migrate(source);
    assert.equal(applied.length, 12, "expected the complete current migration set");

    const now = "2026-11-30T00:00:00.000Z";
    source.exec("INSERT INTO businesses (id, name, industry, site_key, created_at) VALUES ('tenant-a', 'Synthetic A Plumbing', 'plumbing', 'sk_synthetic_tenant_a_0001', '" + now + "')");
    source.exec("INSERT INTO businesses (id, name, industry, site_key, created_at) VALUES ('tenant-b', 'Synthetic B Plumbing', 'plumbing', 'sk_synthetic_tenant_b_0001', '" + now + "')");
    source.exec("INSERT INTO conversations (id, business_id, created_at, updated_at) VALUES ('conv-a', 'tenant-a', '" + now + "', '" + now + "')");
    source.exec("INSERT INTO leads (id, business_id, conversation_id, name, created_at, updated_at) VALUES ('lead-a', 'tenant-a', 'conv-a', 'Synthetic Customer A', '" + now + "', '" + now + "')");

    // VACUUM INTO creates a consistent SQLite snapshot; do not copy a live WAL file.
    source.exec("VACUUM INTO '" + backupPath.replace(/'/g, "''") + "'");
    source.close();
    source = null;

    restored = new SqliteAdapter(backupPath);
    const integrity = await restored.first("PRAGMA integrity_check");
    assert.equal(integrity.integrity_check, "ok");
    assert.deepEqual(await restored.all("PRAGMA foreign_key_check"), []);

    const migrationCount = await restored.first("SELECT COUNT(*) AS n FROM schema_migrations");
    assert.equal(migrationCount.n, 12, "all migrations remain recorded exactly once");
    const migrationNames = await restored.all("SELECT name FROM schema_migrations ORDER BY name");
    assert.equal(new Set(migrationNames.map((r) => r.name)).size, 12);

    const tenantA = forBusiness(restored, "tenant-a");
    const tenantB = forBusiness(restored, "tenant-b");
    const a = await tenantA.dashboard.searchLeads({});
    const b = await tenantB.dashboard.searchLeads({});
    assert.equal(a.total, 1);
    assert.equal(a.rows[0].id, "lead-a");
    assert.equal(b.total, 0, "tenant B must not see tenant A's restored lead");

    const businessCount = await restored.first("SELECT COUNT(*) AS n FROM businesses");
    const leadCount = await restored.first("SELECT COUNT(*) AS n FROM leads");
    assert.equal(businessCount.n, 2);
    assert.equal(leadCount.n, 1);
  } finally {
    try { restored?.close(); } catch {}
    try { source?.close(); } catch {}
    rmSync(dir, { recursive: true, force: true });
  }
});
