-- Audit fix: the replay ledger referenced conversations without ON DELETE CASCADE, so deleting a lead/conversation
-- (or the 12-month retention sweep) failed while a ledger row existed. SQLite cannot alter a foreign key, so rebuild the table.
-- Stored replies contain customer-visible text, so they are also purged after 24h by the scheduled job.
CREATE TABLE chat_request_dedup_new (
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  request_key TEXT NOT NULL CHECK (length(request_key) BETWEEN 8 AND 128),
  conversation_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('processing','completed')),
  response_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  payload_hash TEXT,
  PRIMARY KEY (business_id, request_key),
  FOREIGN KEY (conversation_id, business_id) REFERENCES conversations(id, business_id) ON DELETE CASCADE
);
INSERT INTO chat_request_dedup_new (business_id, request_key, conversation_id, status, response_json, created_at, updated_at, payload_hash)
  SELECT business_id, request_key, conversation_id, status, response_json, created_at, updated_at, payload_hash FROM chat_request_dedup;
DROP TABLE chat_request_dedup;
ALTER TABLE chat_request_dedup_new RENAME TO chat_request_dedup;
CREATE INDEX idx_chat_request_dedup_created ON chat_request_dedup(business_id, created_at);
