-- v0.7: conferences change from season to season (realignment). A team's
-- conference history is a list of the years it changed: each row holds the
-- conference from `from_year` on, until the team's next row. The first row is
-- the team's conference when the dynasty began. A team with no rows has always
-- been in `team.conference`, which stays the conference the team is in now
-- (its last row). A NULL conference is no FBS conference.
CREATE TABLE team_conference (
    team_id     INTEGER NOT NULL REFERENCES team (id) ON DELETE CASCADE,
    from_year   INTEGER NOT NULL CHECK (from_year BETWEEN 2000 AND 2200),
    conference  TEXT    CHECK (conference IS NULL OR length(conference) <= 60),
    PRIMARY KEY (team_id, from_year)
);

-- Before this version, changing a team's conference changed `team.conference`
-- only, and the seasons already recorded for the team (`team_season`) kept the
-- conference they had. Where those disagree, the history is rebuilt from them:
-- the earliest season's conference from the dynasty's start, a change in each
-- season that differs from the one before, and the conference now from the
-- year after the last recorded season.
CREATE TEMP TABLE conference_seasons AS
SELECT t.id AS team_id, d.start_year, s.year, ts.conference, t.conference AS now_conference,
       LAG(ts.conference) OVER (PARTITION BY t.id ORDER BY s.year) AS previous,
       ROW_NUMBER() OVER (PARTITION BY t.id ORDER BY s.year) AS first_order,
       ROW_NUMBER() OVER (PARTITION BY t.id ORDER BY s.year DESC) AS last_order
FROM team_season ts
JOIN team t ON t.id = ts.team_id
JOIN season s ON s.id = ts.season_id
JOIN dynasty d ON d.id = t.dynasty_id
WHERE t.fcs = 0
  AND t.id IN (SELECT ts2.team_id FROM team_season ts2 JOIN team t2 ON t2.id = ts2.team_id
               WHERE ts2.conference IS NOT t2.conference);

INSERT OR IGNORE INTO team_conference (team_id, from_year, conference)
SELECT team_id, MIN(start_year, year), conference FROM conference_seasons WHERE first_order = 1;

INSERT OR IGNORE INTO team_conference (team_id, from_year, conference)
SELECT team_id, year, conference FROM conference_seasons
WHERE first_order > 1 AND conference IS NOT previous;

INSERT OR IGNORE INTO team_conference (team_id, from_year, conference)
SELECT team_id, year + 1, now_conference FROM conference_seasons
WHERE last_order = 1 AND conference IS NOT now_conference AND year < 2200;

DROP TABLE conference_seasons;
