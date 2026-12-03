-- Elite routing rules are tenant-owned and attached to verified business contacts.
-- Empty defaults preserve the safe all-verified-destinations fallback until configured.
ALTER TABLE business_contacts ADD COLUMN routing_categories_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(routing_categories_json));
ALTER TABLE business_contacts ADD COLUMN routing_priorities_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(routing_priorities_json));
