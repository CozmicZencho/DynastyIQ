-- v0.5.7: players' season totals, as the game's season Passing, Rushing,
-- Receiving and Defense tables show them. One row per player per team-season
-- and category. Every value is optional. Values the game calculates
-- (percentages, averages, total tackles) are not stored.
CREATE TABLE player_season_passing (
    team_season_id  INTEGER NOT NULL REFERENCES team_season (id) ON DELETE CASCADE,
    player_id       INTEGER NOT NULL REFERENCES player (id) ON DELETE CASCADE,
    games           INTEGER CHECK (games IS NULL OR games BETWEEN 0 AND 20),
    completions     INTEGER CHECK (completions >= 0),
    attempts        INTEGER CHECK (attempts >= 0),
    yards           INTEGER,
    tds             INTEGER CHECK (tds >= 0),
    interceptions   INTEGER CHECK (interceptions >= 0),
    PRIMARY KEY (team_season_id, player_id),
    CHECK (completions IS NULL OR attempts IS NULL OR completions <= attempts)
);

CREATE TABLE player_season_rushing (
    team_season_id       INTEGER NOT NULL REFERENCES team_season (id) ON DELETE CASCADE,
    player_id            INTEGER NOT NULL REFERENCES player (id) ON DELETE CASCADE,
    games                INTEGER CHECK (games IS NULL OR games BETWEEN 0 AND 20),
    carries              INTEGER CHECK (carries >= 0),
    yards                INTEGER,
    tds                  INTEGER CHECK (tds >= 0),
    runs_20_plus         INTEGER CHECK (runs_20_plus >= 0),
    broken_tackles       INTEGER CHECK (broken_tackles >= 0),
    yards_after_contact  INTEGER,
    long                 INTEGER,
    PRIMARY KEY (team_season_id, player_id)
);

CREATE TABLE player_season_receiving (
    team_season_id   INTEGER NOT NULL REFERENCES team_season (id) ON DELETE CASCADE,
    player_id        INTEGER NOT NULL REFERENCES player (id) ON DELETE CASCADE,
    games            INTEGER CHECK (games IS NULL OR games BETWEEN 0 AND 20),
    receptions       INTEGER CHECK (receptions >= 0),
    yards            INTEGER,
    tds              INTEGER CHECK (tds >= 0),
    long             INTEGER,
    run_after_catch  INTEGER,
    drops            INTEGER CHECK (drops >= 0),
    PRIMARY KEY (team_season_id, player_id)
);

CREATE TABLE player_season_defense (
    team_season_id      INTEGER NOT NULL REFERENCES team_season (id) ON DELETE CASCADE,
    player_id           INTEGER NOT NULL REFERENCES player (id) ON DELETE CASCADE,
    games               INTEGER CHECK (games IS NULL OR games BETWEEN 0 AND 20),
    solo                INTEGER CHECK (solo >= 0),
    assists             INTEGER CHECK (assists >= 0),
    tackles_for_loss    INTEGER CHECK (tackles_for_loss >= 0),
    -- Sacks come in halves.
    sacks               REAL    CHECK (sacks IS NULL OR (sacks >= 0 AND sacks * 2 = CAST(sacks * 2 AS INTEGER))),
    interceptions       INTEGER CHECK (interceptions >= 0),
    interception_yards  INTEGER,
    interception_long   INTEGER,
    PRIMARY KEY (team_season_id, player_id)
);
