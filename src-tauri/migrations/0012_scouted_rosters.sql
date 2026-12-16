-- v0.7: other teams' rosters, read from the game's Rosters screen for scouting.
-- They are kept apart from the coach's roster: a scouted player is a name on a
-- team's list for one season, never a `player` row, so they never mix with the
-- coach's players, their statistics or their careers. The team's overall,
-- offense and defense ratings go in `team_season`'s rating columns.
CREATE TABLE scouted_player (
    id              INTEGER PRIMARY KEY,
    team_season_id  INTEGER NOT NULL REFERENCES team_season (id) ON DELETE CASCADE,
    -- As the screen shows it, like "G.Godleveske".
    name            TEXT    NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 60),
    class_year      TEXT    CHECK (class_year IS NULL OR class_year IN ('FR', 'SO', 'JR', 'SR')),
    redshirted      INTEGER NOT NULL DEFAULT 0 CHECK (redshirted IN (0, 1)),
    redshirting     INTEGER NOT NULL DEFAULT 0 CHECK (redshirting IN (0, 1)),
    position        TEXT    CHECK (position IS NULL OR length(position) <= 10),
    overall         INTEGER CHECK (overall IS NULL OR overall BETWEEN 1 AND 99),
    CHECK (NOT (redshirted = 1 AND redshirting = 1))
);
CREATE UNIQUE INDEX scouted_player_name ON scouted_player (team_season_id, name COLLATE NOCASE);
