-- Fencing token identifies the current owner of a processing idempotency claim.
-- Legacy processing rows have NULL and can only be reclaimed through the stale-claim CAS.
ALTER TABLE chat_request_dedup ADD COLUMN claim_token TEXT;
