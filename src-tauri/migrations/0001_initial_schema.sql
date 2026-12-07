-- DynastyIQ initial schema (v0.2). See docs/data-model.md.
--
-- Conventions:
--   * Every table has an INTEGER primary key `id`, except pure link/detail
--     tables keyed by their parents.
--   * Deleting a dynasty deletes everything that belongs to it (ON DELETE CASCADE).
--   * Statistic columns are NULL when the value was not recorded.
--   * Values that can be calculated (yards per play, averages, completion %)
--     are not stored.
--   * Timestamps are UTC, ISO 8601 text.

-- ---------------------------------------------------------------------------
-- Dynasty structure
-- ---------------------------------------------------------------------------

CREATE TABLE dynasty (
    id          INTEGER PRIMARY KEY,
    name        TEXT    NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
    game_title  TEXT    NOT NULL DEFAULT 'College Football 26' CHECK (length(trim(game_title)) BETWEEN 1 AND 100),
    start_year  INTEGER NOT NULL CHECK (start_year BETWEEN 2000 AND 2200),
    created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE coach (
    id          INTEGER PRIMARY KEY,
    dynasty_id  INTEGER NOT NULL REFERENCES dynasty (id) ON DELETE CASCADE,
    first_name  TEXT    NOT NULL CHECK (length(trim(first_name)) BETWEEN 1 AND 50),
    last_name   TEXT    NOT NULL CHECK (length(trim(last_name)) BETWEEN 1 AND 50),
    archetype   TEXT    CHECK (archetype IS NULL OR length(archetype) <= 50),
    notes       TEXT    CHECK (notes IS NULL OR length(notes) <= 2000)
);
CREATE INDEX coach_dynasty ON coach (dynasty_id);

CREATE TABLE team (
    id            INTEGER PRIMARY KEY,
    dynasty_id    INTEGER NOT NULL REFERENCES dynasty (id) ON DELETE CASCADE,
    school_name   TEXT    NOT NULL CHECK (length(trim(school_name)) BETWEEN 1 AND 60),
    nickname      TEXT    CHECK (nickname IS NULL OR length(nickname) <= 60),
    abbreviation  TEXT    CHECK (abbreviation IS NULL OR length(abbreviation) <= 10),
    UNIQUE (dynasty_id, school_name COLLATE NOCASE)
);

-- Other names the game shows for a team ("TERPS", "UMD"), used to match screenshots.
CREATE TABLE team_alias (
    id       INTEGER PRIMARY KEY,
    team_id  INTEGER NOT NULL REFERENCES team (id) ON DELETE CASCADE,
    alias    TEXT    NOT NULL CHECK (length(trim(alias)) BETWEEN 1 AND 60),
    UNIQUE (team_id, alias COLLATE NOCASE)
);

-- The dynasty year number (year 1, 2, ...) is calculated from dynasty.start_year.
CREATE TABLE season (
    id          INTEGER PRIMARY KEY,
    dynasty_id  INTEGER NOT NULL REFERENCES dynasty (id) ON DELETE CASCADE,
    year        INTEGER NOT NULL CHECK (year BETWEEN 2000 AND 2200),
    UNIQUE (dynasty_id, year)
);

-- A period a coach spent at one team in one role. Overlapping stints for the
-- same coach are rejected by the application.
CREATE TABLE coaching_stint (
    id               INTEGER PRIMARY KEY,
    coach_id         INTEGER NOT NULL REFERENCES coach (id) ON DELETE CASCADE,
    team_id          INTEGER NOT NULL REFERENCES team (id) ON DELETE CASCADE,
    role             TEXT    NOT NULL CHECK (role IN ('head_coach', 'offensive_coordinator', 'defensive_coordinator')),
    start_season_id  INTEGER NOT NULL REFERENCES season (id) ON DELETE CASCADE,
    start_week       INTEGER NOT NULL DEFAULT 0 CHECK (start_week BETWEEN 0 AND 30),
    end_season_id    INTEGER REFERENCES season (id) ON DELETE CASCADE,
    end_week         INTEGER CHECK (end_week IS NULL OR end_week BETWEEN 0 AND 30),
    end_reason       TEXT    CHECK (end_reason IS NULL OR end_reason IN ('hired_away', 'promoted', 'fired', 'resigned', 'retired')),
    -- An ended stint has an end season, an end week, and a reason; a current stint has none.
    CHECK ((end_season_id IS NULL AND end_week IS NULL AND end_reason IS NULL)
        OR (end_season_id IS NOT NULL AND end_week IS NOT NULL AND end_reason IS NOT NULL))
);
CREATE INDEX coaching_stint_coach ON coaching_stint (coach_id);

-- A team in one season: what changes every year.
CREATE TABLE team_season (
    id                   INTEGER PRIMARY KEY,
    team_id              INTEGER NOT NULL REFERENCES team (id) ON DELETE CASCADE,
    season_id            INTEGER NOT NULL REFERENCES season (id) ON DELETE CASCADE,
    conference           TEXT    CHECK (conference IS NULL OR length(conference) <= 60),
    preseason_rank       INTEGER CHECK (preseason_rank IS NULL OR preseason_rank BETWEEN 1 AND 25),
    final_rank           INTEGER CHECK (final_rank IS NULL OR final_rank BETWEEN 1 AND 25),
    conference_champion  INTEGER NOT NULL DEFAULT 0 CHECK (conference_champion IN (0, 1)),
    national_champion    INTEGER NOT NULL DEFAULT 0 CHECK (national_champion IN (0, 1)),
    UNIQUE (team_id, season_id)
);

-- ---------------------------------------------------------------------------
-- Schedule and games
-- ---------------------------------------------------------------------------

-- Week numbers are plain integers (Week 0 = 0); the phase says which part of
-- the season a game belongs to, so the calendar is not tied to one game version.
CREATE TABLE game (
    id                INTEGER PRIMARY KEY,
    season_id         INTEGER NOT NULL REFERENCES season (id) ON DELETE CASCADE,
    week              INTEGER NOT NULL CHECK (week BETWEEN 0 AND 30),
    phase             TEXT    NOT NULL DEFAULT 'regular_season'
                      CHECK (phase IN ('regular_season', 'conference_championship', 'bowl', 'playoff')),
    name              TEXT    CHECK (name IS NULL OR length(name) <= 100),
    home_team_id      INTEGER NOT NULL REFERENCES team (id) ON DELETE CASCADE,
    away_team_id      INTEGER NOT NULL REFERENCES team (id) ON DELETE CASCADE,
    neutral_site      INTEGER NOT NULL DEFAULT 0 CHECK (neutral_site IN (0, 1)),
    home_rank         INTEGER CHECK (home_rank IS NULL OR home_rank BETWEEN 1 AND 25),
    away_rank         INTEGER CHECK (away_rank IS NULL OR away_rank BETWEEN 1 AND 25),
    status            TEXT    NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'final')),
    home_score        INTEGER CHECK (home_score IS NULL OR home_score >= 0),
    away_score        INTEGER CHECK (away_score IS NULL OR away_score >= 0),
    overtime_periods  INTEGER NOT NULL DEFAULT 0 CHECK (overtime_periods BETWEEN 0 AND 20),
    CHECK (home_team_id <> away_team_id),
    -- A final game has both scores; a scheduled game has neither.
    CHECK ((status = 'final' AND home_score IS NOT NULL AND away_score IS NOT NULL)
        OR (status = 'scheduled' AND home_score IS NULL AND away_score IS NULL)),
    UNIQUE (season_id, week, home_team_id, away_team_id)
);
CREATE INDEX game_season_week ON game (season_id, week);
CREATE INDEX game_home_team ON game (home_team_id);
CREATE INDEX game_away_team ON game (away_team_id);

-- Points per period: 1-4 are quarters, 5 is the first overtime, and so on.
CREATE TABLE game_period_score (
    game_id  INTEGER NOT NULL REFERENCES game (id) ON DELETE CASCADE,
    team_id  INTEGER NOT NULL REFERENCES team (id) ON DELETE CASCADE,
    period   INTEGER NOT NULL CHECK (period BETWEEN 1 AND 24),
    points   INTEGER NOT NULL CHECK (points >= 0),
    PRIMARY KEY (game_id, team_id, period)
);

-- ---------------------------------------------------------------------------
-- Game statistics
-- ---------------------------------------------------------------------------

-- The team box score: one row per team per game.
CREATE TABLE game_team_stats (
    game_id                     INTEGER NOT NULL REFERENCES game (id) ON DELETE CASCADE,
    team_id                     INTEGER NOT NULL REFERENCES team (id) ON DELETE CASCADE,
    first_downs                 INTEGER CHECK (first_downs >= 0),
    total_offense               INTEGER,
    total_plays                 INTEGER CHECK (total_plays >= 0),
    rush_attempts               INTEGER CHECK (rush_attempts >= 0),
    rush_yards                  INTEGER,
    rush_tds                    INTEGER CHECK (rush_tds >= 0),
    completions                 INTEGER CHECK (completions >= 0),
    pass_attempts               INTEGER CHECK (pass_attempts >= 0),
    pass_tds                    INTEGER CHECK (pass_tds >= 0),
    passing_yards               INTEGER,
    third_down_conversions      INTEGER CHECK (third_down_conversions >= 0),
    third_down_attempts         INTEGER CHECK (third_down_attempts >= 0),
    fourth_down_conversions     INTEGER CHECK (fourth_down_conversions >= 0),
    fourth_down_attempts        INTEGER CHECK (fourth_down_attempts >= 0),
    two_point_conversions       INTEGER CHECK (two_point_conversions >= 0),
    two_point_attempts          INTEGER CHECK (two_point_attempts >= 0),
    red_zone_tds                INTEGER CHECK (red_zone_tds >= 0),
    red_zone_fgs                INTEGER CHECK (red_zone_fgs >= 0),
    red_zone_pct                INTEGER CHECK (red_zone_pct BETWEEN 0 AND 100),
    turnovers                   INTEGER CHECK (turnovers >= 0),
    fumbles_lost                INTEGER CHECK (fumbles_lost >= 0),
    interceptions_thrown        INTEGER CHECK (interceptions_thrown >= 0),
    punt_return_yards           INTEGER,
    kick_return_yards           INTEGER,
    total_yards                 INTEGER,
    punts                       INTEGER CHECK (punts >= 0),
    punt_average                REAL    CHECK (punt_average >= 0),
    penalties                   INTEGER CHECK (penalties >= 0),
    penalty_yards               INTEGER CHECK (penalty_yards >= 0),
    time_of_possession_seconds  INTEGER CHECK (time_of_possession_seconds BETWEEN 0 AND 3600),
    PRIMARY KEY (game_id, team_id),
    CHECK (completions IS NULL OR pass_attempts IS NULL OR completions <= pass_attempts),
    CHECK (third_down_conversions IS NULL OR third_down_attempts IS NULL OR third_down_conversions <= third_down_attempts),
    CHECK (fourth_down_conversions IS NULL OR fourth_down_attempts IS NULL OR fourth_down_conversions <= fourth_down_attempts),
    CHECK (two_point_conversions IS NULL OR two_point_attempts IS NULL OR two_point_conversions <= two_point_attempts)
);

-- ---------------------------------------------------------------------------
-- Players
-- ---------------------------------------------------------------------------

CREATE TABLE player (
    id          INTEGER PRIMARY KEY,
    dynasty_id  INTEGER NOT NULL REFERENCES dynasty (id) ON DELETE CASCADE,
    first_name  TEXT    CHECK (first_name IS NULL OR length(trim(first_name)) BETWEEN 1 AND 50),
    last_name   TEXT    NOT NULL CHECK (length(trim(last_name)) BETWEEN 1 AND 50),
    position    TEXT    CHECK (position IS NULL OR length(position) <= 10)
);
CREATE INDEX player_dynasty ON player (dynasty_id);

CREATE TABLE player_season (
    id              INTEGER PRIMARY KEY,
    player_id       INTEGER NOT NULL REFERENCES player (id) ON DELETE CASCADE,
    team_season_id  INTEGER NOT NULL REFERENCES team_season (id) ON DELETE CASCADE,
    jersey_number   INTEGER CHECK (jersey_number IS NULL OR jersey_number BETWEEN 0 AND 99),
    class_year      TEXT    CHECK (class_year IS NULL OR class_year IN ('FR', 'SO', 'JR', 'SR')),
    redshirt        INTEGER NOT NULL DEFAULT 0 CHECK (redshirt IN (0, 1)),
    position        TEXT    CHECK (position IS NULL OR length(position) <= 10),
    overall         INTEGER CHECK (overall IS NULL OR overall BETWEEN 1 AND 99),
    UNIQUE (player_id, team_season_id)
);

CREATE TABLE player_game_passing (
    game_id        INTEGER NOT NULL REFERENCES game (id) ON DELETE CASCADE,
    player_id      INTEGER NOT NULL REFERENCES player (id) ON DELETE CASCADE,
    team_id        INTEGER NOT NULL REFERENCES team (id) ON DELETE CASCADE,
    rating         REAL,
    yards          INTEGER,
    tds            INTEGER CHECK (tds >= 0),
    interceptions  INTEGER CHECK (interceptions >= 0),
    long           INTEGER,
    sacks          INTEGER CHECK (sacks >= 0),
    completions    INTEGER CHECK (completions >= 0),
    attempts       INTEGER CHECK (attempts >= 0),
    PRIMARY KEY (game_id, player_id),
    CHECK (completions IS NULL OR attempts IS NULL OR completions <= attempts)
);

CREATE TABLE player_game_rushing (
    game_id              INTEGER NOT NULL REFERENCES game (id) ON DELETE CASCADE,
    player_id            INTEGER NOT NULL REFERENCES player (id) ON DELETE CASCADE,
    team_id              INTEGER NOT NULL REFERENCES team (id) ON DELETE CASCADE,
    carries              INTEGER CHECK (carries >= 0),
    yards                INTEGER,
    tds                  INTEGER CHECK (tds >= 0),
    fumbles              INTEGER CHECK (fumbles >= 0),
    broken_tackles       INTEGER CHECK (broken_tackles >= 0),
    yards_after_contact  INTEGER,
    long                 INTEGER,
    runs_20_plus         INTEGER CHECK (runs_20_plus >= 0),
    PRIMARY KEY (game_id, player_id)
);

CREATE TABLE player_game_receiving (
    game_id          INTEGER NOT NULL REFERENCES game (id) ON DELETE CASCADE,
    player_id        INTEGER NOT NULL REFERENCES player (id) ON DELETE CASCADE,
    team_id          INTEGER NOT NULL REFERENCES team (id) ON DELETE CASCADE,
    receptions       INTEGER CHECK (receptions >= 0),
    yards            INTEGER,
    tds              INTEGER CHECK (tds >= 0),
    run_after_catch  INTEGER,
    long             INTEGER,
    drops            INTEGER CHECK (drops >= 0),
    PRIMARY KEY (game_id, player_id)
);

-- ---------------------------------------------------------------------------
-- Imports
-- ---------------------------------------------------------------------------

-- Screenshots are read once and discarded; only a fingerprint is kept so the
-- same screenshot is not imported twice.
CREATE TABLE screenshot_import (
    id           INTEGER PRIMARY KEY,
    game_id      INTEGER NOT NULL REFERENCES game (id) ON DELETE CASCADE,
    image_hash   TEXT    NOT NULL CHECK (length(image_hash) = 64),
    screen_type  TEXT    NOT NULL CHECK (screen_type IN ('box_score', 'passing', 'rushing', 'receiving')),
    team_shown   TEXT,
    imported_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    UNIQUE (game_id, image_hash)
);
CREATE INDEX screenshot_import_hash ON screenshot_import (image_hash);
