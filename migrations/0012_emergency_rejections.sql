-- KI-59 (Option B in docs/ALERT_FLOOD_PROTECTION.md): when an emergency message is refused (rate limit, busy chat,
-- outage) the customer still gets safety guidance, and the business sees that it happened. This table stores ONLY a
-- count per business per hour: no message text, no contact details, no IP address.
CREATE TABLE emergency_rejections (
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  hour TEXT NOT NULL,
  n INTEGER NOT NULL CHECK (n >= 0),
  PRIMARY KEY (business_id, hour)
);
