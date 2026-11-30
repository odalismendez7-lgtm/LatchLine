-- Stage 7: idempotent usage event receipts.
-- These opaque event IDs prevent retries from incrementing the same tenant metric twice.
-- No customer message, contact detail, IP address, or conversation ID is stored here.
CREATE TABLE usage_events (
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL CHECK (length(event_id) BETWEEN 16 AND 128),
  metric_key TEXT NOT NULL CHECK (length(metric_key) BETWEEN 1 AND 100),
  period_start TEXT NOT NULL CHECK (length(period_start) = 10),
  amount INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 1000000),
  created_at TEXT NOT NULL,
  PRIMARY KEY (business_id, event_id)
);
CREATE INDEX idx_usage_events_period ON usage_events(business_id, metric_key, period_start);

CREATE TRIGGER usage_events_increment_counter
AFTER INSERT ON usage_events
BEGIN
  INSERT INTO usage_counters (business_id, metric_key, period_start, count, updated_at)
  VALUES (NEW.business_id, NEW.metric_key, NEW.period_start, NEW.amount, NEW.created_at)
  ON CONFLICT (business_id, metric_key, period_start)
  DO UPDATE SET count = usage_counters.count + excluded.count, updated_at = excluded.updated_at;
END;
