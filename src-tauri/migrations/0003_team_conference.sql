-- v0.3: new dynasties start with the 136 FBS teams.
--
-- The team's conference now. A season's conference (after realignment) is
-- kept on team_season.
ALTER TABLE team ADD COLUMN conference TEXT CHECK (conference IS NULL OR length(conference) <= 60);
