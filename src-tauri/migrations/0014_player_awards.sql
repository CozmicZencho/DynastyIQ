-- v0.7: individual awards the coach's players won (the Heisman Trophy and the
-- rest of the game's national player awards). One row per award per team
-- season: an award has one winner, and only the coach's players are kept.
-- `award` is a key from `AWARDS` in `src/models/player_awards.rs`; it is not
-- listed in a CHECK so the list can follow the game without a migration.
CREATE TABLE player_award (
    team_season_id  INTEGER NOT NULL REFERENCES team_season (id) ON DELETE CASCADE,
    award           TEXT    NOT NULL CHECK (length(award) BETWEEN 1 AND 40),
    player_id       INTEGER NOT NULL REFERENCES player (id) ON DELETE CASCADE,
    PRIMARY KEY (team_season_id, award)
);

CREATE INDEX player_award_player ON player_award (player_id);
