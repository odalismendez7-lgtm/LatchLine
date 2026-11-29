-- Stage 7C (KI-65): idempotent chat retries. The widget gives every message a random client message id. The server
-- records one receipt per (business, id) BEFORE processing, then stores the response it produced. A retry of the same
-- message (browser never got the answer, double click, concurrent duplicate) replays the stored response instead of
-- running the engine again, so it cannot create a second conversation, lead, message or notification.
-- request_hash is a keyed hash of (message, conversationId): the same id with different content is refused.
-- Receipts are short-lived (purged by the scheduled job after about a day) and are tenant-scoped.
CREATE TABLE message_receipts (
  business_id       TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  client_message_id TEXT NOT NULL,
  request_hash      TEXT NOT NULL,
  status            TEXT NOT NULL CHECK (status IN ('processing', 'done')),
  response_json     TEXT,
  created_at        TEXT NOT NULL,
  PRIMARY KEY (business_id, client_message_id)
);
CREATE INDEX idx_message_receipts_age ON message_receipts(business_id, created_at);
