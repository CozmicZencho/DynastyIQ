-- v0.5.9: the roster screen's NIL and dev trait for each player's season.
-- `nil`: what the player is paid in NIL that season, as the roster's NIL column shows it.
-- `dev_trait`: how fast the player develops (the roster's DEV icon).
ALTER TABLE player_season ADD COLUMN nil INTEGER CHECK (nil IS NULL OR nil >= 0);
ALTER TABLE player_season ADD COLUMN dev_trait TEXT
    CHECK (dev_trait IS NULL OR dev_trait IN ('normal', 'impact', 'star', 'elite'));
