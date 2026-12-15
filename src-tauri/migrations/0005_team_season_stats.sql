-- v0.5.6: your team's season totals, as the game's season statistics tables show them.
-- One row per team-season. Every value is optional. Values the game calculates
-- (per-game averages, turnover margin) are not stored.
CREATE TABLE team_season_stats (
    team_season_id        INTEGER PRIMARY KEY REFERENCES team_season (id) ON DELETE CASCADE,
    games                 INTEGER CHECK (games IS NULL OR games BETWEEN 0 AND 20),
    points                INTEGER CHECK (points IS NULL OR points >= 0),
    total_yards           INTEGER,
    pass_yards            INTEGER,
    pass_tds              INTEGER CHECK (pass_tds IS NULL OR pass_tds >= 0),
    rush_yards            INTEGER,
    rush_tds              INTEGER CHECK (rush_tds IS NULL OR rush_tds >= 0),
    first_downs           INTEGER CHECK (first_downs IS NULL OR first_downs >= 0),
    points_allowed        INTEGER CHECK (points_allowed IS NULL OR points_allowed >= 0),
    yards_allowed         INTEGER,
    pass_yards_allowed    INTEGER,
    rush_yards_allowed    INTEGER,
    sacks                 INTEGER CHECK (sacks IS NULL OR sacks >= 0),
    interceptions_thrown  INTEGER CHECK (interceptions_thrown IS NULL OR interceptions_thrown >= 0),
    fumbles_lost          INTEGER CHECK (fumbles_lost IS NULL OR fumbles_lost >= 0),
    interceptions         INTEGER CHECK (interceptions IS NULL OR interceptions >= 0),
    fumbles_recovered     INTEGER CHECK (fumbles_recovered IS NULL OR fumbles_recovered >= 0)
);
