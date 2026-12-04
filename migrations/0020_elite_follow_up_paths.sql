-- Elite conditional follow-up branches, scoped to each business.
ALTER TABLE follow_up_settings
  ADD COLUMN paths_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(paths_json));
