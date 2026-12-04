-- Leased, bounded follow-up delivery state. Provider sends remain disabled until explicitly enabled.
ALTER TABLE follow_up_jobs ADD COLUMN max_attempts INTEGER NOT NULL DEFAULT 5 CHECK(max_attempts BETWEEN 1 AND 10);
ALTER TABLE follow_up_jobs ADD COLUMN next_attempt_at TEXT;
ALTER TABLE follow_up_jobs ADD COLUMN lease_token TEXT;
ALTER TABLE follow_up_jobs ADD COLUMN lease_until TEXT;
ALTER TABLE follow_up_jobs ADD COLUMN delivered_at TEXT;
CREATE INDEX idx_follow_up_claim ON follow_up_jobs(business_id,status,next_attempt_at,due_at,lease_until);
CREATE INDEX idx_follow_up_provider_message ON follow_up_jobs(business_id,provider_message_id);
