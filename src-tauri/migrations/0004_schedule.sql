-- v0.3 step 3b: the season schedule.

-- A generic opponent for every FCS school. It can be scheduled but cannot be the coach's team.
ALTER TABLE team ADD COLUMN fcs INTEGER NOT NULL DEFAULT 0 CHECK (fcs IN (0, 1));

INSERT INTO team (dynasty_id, school_name, fcs)
SELECT d.id, 'FCS', 1 FROM dynasty d
WHERE NOT EXISTS (SELECT 1 FROM team t WHERE t.dynasty_id = d.id AND t.school_name = 'FCS' COLLATE NOCASE);

-- Whether the CPU simulated the game instead of the user playing it.
ALTER TABLE game ADD COLUMN simulated INTEGER NOT NULL DEFAULT 0 CHECK (simulated IN (0, 1));
