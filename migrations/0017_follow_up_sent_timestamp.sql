-- Track when a follow-up was actually sent so a later customer reply can stop the sequence.
ALTER TABLE follow_up_jobs ADD COLUMN sent_at TEXT;
CREATE INDEX idx_follow_up_sent_reply ON follow_up_jobs(business_id, conversation_id, status, sent_at);
