-- Tenant-owned follow-up timing. Defaults are tier-specific; no jobs are created by this table.
CREATE TABLE follow_up_settings (
  business_id TEXT PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  delays_minutes_json TEXT NOT NULL CHECK(json_valid(delays_minutes_json)),
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
