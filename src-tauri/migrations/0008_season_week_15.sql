-- v0.5.10: some years of the game skip Week 15 (Week 14 is followed by the
-- conference championships). `has_week_15` is 0 for those seasons, so the
-- schedule leaves the week out. Set from a schedule read or by hand.
ALTER TABLE season ADD COLUMN has_week_15 INTEGER NOT NULL DEFAULT 1 CHECK (has_week_15 IN (0, 1));
