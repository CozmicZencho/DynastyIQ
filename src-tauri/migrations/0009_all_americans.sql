-- v0.6: All-American teams, as the game's All-Americans screen lists them.
-- One row per player per list. A list is a season, a scope ('National' or a
-- conference), and a team (1st, 2nd, Freshman, Preseason 1st, Preseason 2nd);
-- saving a list replaces all of its rows. Players of any school are kept, by
-- name and school only: the list is the award. The coach's own players are the
-- rows whose school is the coach's team that season (worked out, not stored).
CREATE TABLE all_american (
    id          INTEGER PRIMARY KEY,
    season_id   INTEGER NOT NULL REFERENCES season (id) ON DELETE CASCADE,
    scope       TEXT    NOT NULL CHECK (length(scope) BETWEEN 1 AND 40),
    team        TEXT    NOT NULL
        CHECK (team IN ('first', 'second', 'freshman', 'preseason_first', 'preseason_second')),
    -- Order on the list as saved.
    slot        INTEGER NOT NULL CHECK (slot >= 0),
    position    TEXT    NOT NULL CHECK (length(position) BETWEEN 1 AND 4),
    name        TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
    school_id   INTEGER NOT NULL REFERENCES team (id) ON DELETE CASCADE,
    -- The school's rank as the screen showed it.
    rank        INTEGER CHECK (rank IS NULL OR rank BETWEEN 1 AND 25),
    class_year  TEXT    CHECK (class_year IS NULL OR class_year IN ('FR', 'SO', 'JR', 'SR')),
    redshirted  INTEGER NOT NULL DEFAULT 0 CHECK (redshirted IN (0, 1)),
    UNIQUE (season_id, scope, team, slot)
);

CREATE INDEX all_american_season ON all_american (season_id);
