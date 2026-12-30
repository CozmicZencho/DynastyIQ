-- v0.7: custom teams. In the game, a Team Builder school takes the place of an
-- existing school in a dynasty, with its conference and schedule. The app does
-- the same: the replaced school's team row is renamed, so it keeps its place
-- and conference history, and `replaced_school` keeps the name of the school it
-- replaced. A team with a `replaced_school` is a custom team.
ALTER TABLE team ADD COLUMN replaced_school TEXT
    CHECK (replaced_school IS NULL OR length(trim(replaced_school)) BETWEEN 1 AND 60);
