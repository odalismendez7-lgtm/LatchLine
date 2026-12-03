-- Consent-bound operational follow-up queue. No customer is opted in by default.
CREATE TABLE follow_up_consents (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  lead_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK(channel IN ('email','sms')),
  destination TEXT NOT NULL CHECK(length(destination) BETWEEN 5 AND 254),
  consent_method TEXT NOT NULL CHECK(consent_method IN ('web_chat_explicit_yes','inbound_explicit_yes')),
  granted_at TEXT NOT NULL,
  revoked_at TEXT,
  FOREIGN KEY (lead_id, business_id) REFERENCES leads(id, business_id) ON DELETE CASCADE,
  UNIQUE (id, business_id),
  UNIQUE (business_id, lead_id, channel, destination)
);
CREATE INDEX idx_follow_up_consent_active ON follow_up_consents(business_id, lead_id, revoked_at);

CREATE TABLE follow_up_jobs (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  lead_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  consent_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK(channel IN ('email','sms')),
  recipient TEXT NOT NULL,
  sequence_no INTEGER NOT NULL CHECK(sequence_no BETWEEN 1 AND 5),
  due_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('queued','sending','sent','delivered','failed','cancelled')),
  idempotency_key TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts >= 0),
  provider_id TEXT,
  provider_message_id TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (lead_id, business_id) REFERENCES leads(id, business_id) ON DELETE CASCADE,
  FOREIGN KEY (conversation_id, business_id) REFERENCES conversations(id, business_id) ON DELETE CASCADE,
  FOREIGN KEY (consent_id, business_id) REFERENCES follow_up_consents(id, business_id) ON DELETE CASCADE,
  UNIQUE (business_id, idempotency_key),
  UNIQUE (id, business_id)
);
CREATE INDEX idx_follow_up_due ON follow_up_jobs(business_id, status, due_at);
