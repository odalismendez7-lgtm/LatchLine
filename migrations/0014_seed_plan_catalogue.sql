-- Stage 7: canonical LATCHLINE tier catalogue.
-- Seeds reusable plan definitions only. No business is assigned a plan and no
-- subscription is activated by this migration. Billing remains disconnected.
INSERT INTO plans (id, name, display_price_cents, currency, active, created_at)
VALUES
  ('essential', 'Essential', 10000, 'USD', 1, '2026-12-03T00:00:00.000Z'),
  ('growth', 'Growth', 15000, 'USD', 1, '2026-12-03T00:00:00.000Z'),
  ('elite', 'Elite', 20000, 'USD', 1, '2026-12-03T00:00:00.000Z')
ON CONFLICT(id) DO UPDATE SET
  name = excluded.name,
  display_price_cents = excluded.display_price_cents,
  currency = excluded.currency,
  active = excluded.active;

INSERT INTO plan_entitlements (plan_id, feature_key, value_json)
VALUES
  ('essential', 'website_receptionist', 'true'),
  ('essential', 'emergency_safety', 'true'),
  ('essential', 'emergency_handoff', 'true'),
  ('essential', 'lead_capture', '"standard"'),
  ('essential', 'languages', '["en"]'),
  ('essential', 'follow_up', '"basic"'),
  ('essential', 'staff_routing', '"single"'),
  ('essential', 'analytics', '"basic"'),
  ('essential', 'customization', '"basic"'),

  ('growth', 'website_receptionist', 'true'),
  ('growth', 'emergency_safety', 'true'),
  ('growth', 'emergency_handoff', 'true'),
  ('growth', 'lead_capture', '"advanced"'),
  ('growth', 'languages', '["en","es"]'),
  ('growth', 'follow_up', '"expanded"'),
  ('growth', 'staff_routing', '"multiple"'),
  ('growth', 'analytics', '"expanded"'),
  ('growth', 'customization', '"expanded"'),

  ('elite', 'website_receptionist', 'true'),
  ('elite', 'emergency_safety', 'true'),
  ('elite', 'emergency_handoff', 'true'),
  ('elite', 'lead_capture', '"advanced"'),
  ('elite', 'languages', '["en","es"]'),
  ('elite', 'follow_up', '"advanced"'),
  ('elite', 'staff_routing', '"advanced"'),
  ('elite', 'analytics', '"advanced"'),
  ('elite', 'customization', '"advanced"')
ON CONFLICT(plan_id, feature_key) DO UPDATE SET value_json = excluded.value_json;
