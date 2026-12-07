-- DynastyIQ v0.2.1: polls and rankings, redshirts, the playoff bracket, and team ratings.
-- See docs/data-model.md.

-- ---------------------------------------------------------------------------
-- Polls
-- ---------------------------------------------------------------------------

-- Which polls a dynasty keeps. New dynasties start with the AP poll; the user
-- can add the Coaches poll or the CFP rankings, or remove them all.
-- `final_top_25` turns on recording the whole final Top 25 for that poll.
CREATE TABLE dynasty_poll (
    dynasty_id    INTEGER NOT NULL REFERENCES dynasty (id) ON DELETE CASCADE,
    poll          TEXT    NOT NULL CHECK (poll IN ('ap', 'coaches', 'cfp')),
    final_top_25  INTEGER NOT NULL DEFAULT 0 CHECK (final_top_25 IN (0, 1)),
    PRIMARY KEY (dynasty_id, poll)
);

INSERT INTO dynasty_poll (dynasty_id, poll) SELECT id, 'ap' FROM dynasty;

CREATE TRIGGER dynasty_default_poll AFTER INSERT ON dynasty
BEGIN
    INSERT INTO dynasty_poll (dynasty_id, poll) VALUES (NEW.id, 'ap');
END;

-- A team's preseason or final rank in one poll. A row with no rank means the
-- team was unranked; no row means it was not recorded.
CREATE TABLE team_season_rank (
    team_season_id  INTEGER NOT NULL REFERENCES team_season (id) ON DELETE CASCADE,
    poll            TEXT    NOT NULL CHECK (poll IN ('ap', 'coaches', 'cfp')),
    moment          TEXT    NOT NULL CHECK (moment IN ('preseason', 'final')),
    rank            INTEGER CHECK (rank IS NULL OR rank BETWEEN 1 AND 25),
    PRIMARY KEY (team_season_id, poll, moment)
);

-- Ranks recorded in v0.2 were for the AP poll.
INSERT INTO team_season_rank (team_season_id, poll, moment, rank)
    SELECT id, 'ap', 'preseason', preseason_rank FROM team_season WHERE preseason_rank IS NOT NULL;
INSERT INTO team_season_rank (team_season_id, poll, moment, rank)
    SELECT id, 'ap', 'final', final_rank FROM team_season WHERE final_rank IS NOT NULL;

ALTER TABLE team_season DROP COLUMN preseason_rank;
ALTER TABLE team_season DROP COLUMN final_rank;

-- A Top 25 the user chose to record: a weekly poll (week 0-30) or the final
-- poll (no week). Spots can be left empty.
CREATE TABLE poll_release (
    id         INTEGER PRIMARY KEY,
    season_id  INTEGER NOT NULL REFERENCES season (id) ON DELETE CASCADE,
    poll       TEXT    NOT NULL CHECK (poll IN ('ap', 'coaches', 'cfp')),
    week       INTEGER CHECK (week IS NULL OR week BETWEEN 0 AND 30)
);
CREATE UNIQUE INDEX poll_release_unique ON poll_release (season_id, poll, ifnull(week, -1));

CREATE TABLE poll_entry (
    poll_release_id  INTEGER NOT NULL REFERENCES poll_release (id) ON DELETE CASCADE,
    rank             INTEGER NOT NULL CHECK (rank BETWEEN 1 AND 25),
    team_id          INTEGER NOT NULL REFERENCES team (id) ON DELETE CASCADE,
    PRIMARY KEY (poll_release_id, rank),
    UNIQUE (poll_release_id, team_id)
);

-- ---------------------------------------------------------------------------
-- Team ratings
-- ---------------------------------------------------------------------------

ALTER TABLE team_season ADD COLUMN overall_rating INTEGER CHECK (overall_rating IS NULL OR overall_rating BETWEEN 1 AND 99);
ALTER TABLE team_season ADD COLUMN offense_rating INTEGER CHECK (offense_rating IS NULL OR offense_rating BETWEEN 1 AND 99);
ALTER TABLE team_season ADD COLUMN defense_rating INTEGER CHECK (defense_rating IS NULL OR defense_rating BETWEEN 1 AND 99);

-- ---------------------------------------------------------------------------
-- Redshirts
-- ---------------------------------------------------------------------------

-- `redshirting`: this is the season the player sat out to save a year.
-- `redshirted`: the player has already used their redshirt, shown as "(RS)".
ALTER TABLE player_season RENAME COLUMN redshirt TO redshirted;
ALTER TABLE player_season ADD COLUMN redshirting INTEGER NOT NULL DEFAULT 0 CHECK (redshirting IN (0, 1));

-- ---------------------------------------------------------------------------
-- College Football Playoff
-- ---------------------------------------------------------------------------

-- The 12 seeded teams. Seeds 1-4 have a first-round bye.
CREATE TABLE playoff_seed (
    season_id  INTEGER NOT NULL REFERENCES season (id) ON DELETE CASCADE,
    seed       INTEGER NOT NULL CHECK (seed BETWEEN 1 AND 12),
    team_id    INTEGER NOT NULL REFERENCES team (id) ON DELETE CASCADE,
    PRIMARY KEY (season_id, seed),
    UNIQUE (season_id, team_id)
);

-- The result of one bracket game. The two teams come from the seeds and the
-- earlier rounds, so only the winner is stored. `game_id` links the user's own
-- playoff game, which has the full statistics.
CREATE TABLE playoff_result (
    season_id       INTEGER NOT NULL REFERENCES season (id) ON DELETE CASCADE,
    round           TEXT    NOT NULL CHECK (round IN ('first_round', 'quarterfinal', 'semifinal', 'championship')),
    slot            INTEGER NOT NULL,
    winner_team_id  INTEGER NOT NULL REFERENCES team (id) ON DELETE CASCADE,
    winner_score    INTEGER CHECK (winner_score IS NULL OR winner_score >= 0),
    loser_score     INTEGER CHECK (loser_score IS NULL OR loser_score >= 0),
    bowl_name       TEXT    CHECK (bowl_name IS NULL OR length(bowl_name) <= 100),
    game_id         INTEGER REFERENCES game (id) ON DELETE SET NULL,
    PRIMARY KEY (season_id, round, slot),
    CHECK ((round IN ('first_round', 'quarterfinal') AND slot BETWEEN 1 AND 4)
        OR (round = 'semifinal' AND slot IN (1, 2))
        OR (round = 'championship' AND slot = 1)),
    CHECK ((winner_score IS NULL AND loser_score IS NULL)
        OR (winner_score IS NOT NULL AND loser_score IS NOT NULL AND winner_score > loser_score))
);
