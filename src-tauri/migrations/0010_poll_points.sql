-- v0.6.4: Top 25s read from the game's poll tables keep each team's poll points
-- and first-place votes. Both are optional: the Top 25 grid and hand-entered
-- Top 25s have neither.
ALTER TABLE poll_entry ADD COLUMN points INTEGER CHECK (points IS NULL OR points >= 0);
ALTER TABLE poll_entry ADD COLUMN first_place_votes INTEGER CHECK (first_place_votes IS NULL OR first_place_votes >= 0);
