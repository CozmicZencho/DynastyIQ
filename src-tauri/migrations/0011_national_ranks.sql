-- v0.6: the coach's players' national ranks, as the game's national player
-- leader tables show them. One row per player per statistic and team-season.
-- Only the coach's team's players are kept; the rest of the country waits for
-- v2.0. The value ranked is not stored here: it is the player's season total
-- (or what the recorded games add up to).
CREATE TABLE player_national_rank (
    team_season_id  INTEGER NOT NULL REFERENCES team_season (id) ON DELETE CASCADE,
    player_id       INTEGER NOT NULL REFERENCES player (id) ON DELETE CASCADE,
    stat            TEXT    NOT NULL CHECK (stat IN (
        'passing_yards', 'passing_tds', 'rushing_yards', 'rushing_tds',
        'receptions', 'receiving_yards', 'receiving_tds',
        'tackles', 'tackles_for_loss', 'sacks', 'interceptions')),
    rank            INTEGER NOT NULL CHECK (rank BETWEEN 1 AND 999),
    PRIMARY KEY (team_season_id, player_id, stat)
);
