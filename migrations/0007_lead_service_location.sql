-- Stage 7C (KI-63): optional service location on a lead. Both columns are exactly what the customer typed (trimmed,
-- control characters refused); the application never expands, reformats or guesses them. NULL = not given.
ALTER TABLE leads ADD COLUMN address TEXT;
ALTER TABLE leads ADD COLUMN unit TEXT;
