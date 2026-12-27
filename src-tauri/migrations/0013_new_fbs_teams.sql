-- v0.7.5: North Dakota State (Mountain West) and Sacramento State (MAC) moved up
-- to FBS for 2026, making 138 FBS teams. New dynasties get them from
-- `models/fbs.rs`; this adds them to existing dynasties that have the FBS teams
-- (any team with a conference). A team of the same name the user added is
-- kept, and gets the nickname, abbreviation and conference it was missing.

INSERT INTO team (dynasty_id, school_name, nickname, abbreviation, conference)
SELECT d.id, n.school_name, n.nickname, n.abbreviation, n.conference
FROM dynasty d
CROSS JOIN (
    SELECT 'North Dakota State' AS school_name, 'Bison' AS nickname, 'NDSU' AS abbreviation, 'Mountain West' AS conference
    UNION ALL
    SELECT 'Sacramento State', 'Hornets', 'SAC', 'MAC'
) n
WHERE EXISTS (SELECT 1 FROM team t WHERE t.dynasty_id = d.id AND t.conference IS NOT NULL)
  AND NOT EXISTS (
      SELECT 1 FROM team t WHERE t.dynasty_id = d.id AND t.school_name = n.school_name COLLATE NOCASE
  );

UPDATE team SET
    nickname = COALESCE(nickname, 'Bison'),
    abbreviation = COALESCE(abbreviation, 'NDSU'),
    conference = COALESCE(conference, 'Mountain West')
WHERE school_name = 'North Dakota State' COLLATE NOCASE AND fcs = 0;

UPDATE team SET
    nickname = COALESCE(nickname, 'Hornets'),
    abbreviation = COALESCE(abbreviation, 'SAC'),
    conference = COALESCE(conference, 'MAC')
WHERE school_name = 'Sacramento State' COLLATE NOCASE AND fcs = 0;
