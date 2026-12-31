// @ts-check
/**
 * A fake DynastyIQ backend for looking at pages in a plain browser.
 *
 * Playwright loads this file into the page before the app starts. It sets
 * `window.isTauri` and `window.__TAURI_INTERNALS__.invoke`, so every call
 * through `src/services/tauri.ts` gets an answer from the data below instead
 * of the Rust backend.
 *
 * The data is one fictional dynasty: Maryland, head coach since 2026, with a
 * finished 2026 season and 2027 in progress. Player names are made up (the
 * repository is public). Game 1 (2026 Week 1 at BYU) has everything recorded:
 * quarter scores, both box scores, player lines, a flagged consistency check,
 * and a bowl rematch listed under "Other games".
 *
 * Types come from `src/types`. Check this file against them after changing
 * either one: `node .claude/skills/page-screenshot/check-mock.cjs`.
 *
 * Reading screenshots on a game page (`--upload Screenshots --click "/^Read \d/"`) answers with
 * a sample box score and player lines for 2027 Week 3 at Virginia (game 23):
 * a few values flagged, a returning player and an unknown name to choose, and
 * one screenshot that isn't a stats screen.
 *
 * Variants (set `window.__MOCK_VARIANT` before this file runs):
 *   "empty": no dynasties yet, for the first-run screens.
 */

/** @typedef {import("../../../src/types/dynasty").Team} Team */
/** @typedef {import("../../../src/types/export").ExportResult} ExportResult */
/** @typedef {import("../../../src/types/dynasty").DynastySummary} DynastySummary */
/** @typedef {import("../../../src/types/dynasty").FbsTeam} FbsTeam */
/** @typedef {import("../../../src/types/dynasty").TeamConference} TeamConference */
/** @typedef {import("../../../src/types/dynasty").TeamAlias} TeamAlias */
/** @typedef {import("../../../src/types/schedule").Season} Season */
/** @typedef {import("../../../src/types/moments").GameMoment} GameMoment */
/** @typedef {import("../../../src/types/schedule").CalendarWeek} CalendarWeek */
/** @typedef {import("../../../src/types/schedule").ScheduleGame} ScheduleGame */
/** @typedef {import("../../../src/types/schedule").Schedule} Schedule */
/** @typedef {import("../../../src/types/career").Career} Career */
/** @typedef {import("../../../src/types/career").CareerJob} CareerJob */
/** @typedef {import("../../../src/types/career").DynastyOverview} DynastyOverview */
/** @typedef {import("../../../src/types/career").CareerDashboard} CareerDashboard */
/** @typedef {import("../../../src/types/career").SeasonDeletion} SeasonDeletion */
/** @typedef {import("../../../src/types/career").Record} WinLoss */
/** @typedef {import("../../../src/types/roster").RosterEntry} RosterEntry */
/** @typedef {import("../../../src/types/roster").SeasonRoster} SeasonRoster */
/** @typedef {import("../../../src/types/scouting").ScoutedRoster} ScoutedRoster */
/** @typedef {import("../../../src/types/scouting").ScoutedRosterSummary} ScoutedRosterSummary */
/** @typedef {import("../../../src/types/scouting").RecognizedScouting} RecognizedScouting */
/** @typedef {import("../../../src/types/rankings").SeasonRankings} SeasonRankings */
/** @typedef {import("../../../src/types/rankings").Bracket} Bracket */
/** @typedef {import("../../../src/types/rankings").BracketGame} BracketGame */
/** @typedef {import("../../../src/types/games").GamePage} GamePage */
/** @typedef {import("../../../src/types/games").TeamGameStats} TeamGameStats */
/** @typedef {import("../../../src/types/recognition").RecognizedGame} RecognizedGame */
/** @typedef {import("../../../src/types/recognition").RecognizedSchedule} RecognizedSchedule */
/** @typedef {import("../../../src/types/recognition").RecognizedWeek} RecognizedWeek */
/** @typedef {import("../../../src/types/recognition").RecognizedSeasonTotals} RecognizedSeasonTotals */
/** @typedef {import("../../../src/types/recognition").RecognizedRankings} RecognizedRankings */
/** @typedef {import("../../../src/types/seasonStats").SeasonTotals} SeasonTotals */
/** @typedef {import("../../../src/types/teamEfficiency").TeamEfficiency} TeamEfficiency */
/** @typedef {import("../../../src/types/teamEfficiency").EfficiencyUnit} EfficiencyUnit */
/** @typedef {import("../../../src/types/teamEfficiency").GameEfficiency} GameEfficiency */
/** @typedef {import("../../../src/types/teamEfficiency").AdvancedGroup} AdvancedGroup */
/** @typedef {import("../../../src/types/teamEfficiency").AdvancedUnit} AdvancedUnit */
/** @typedef {import("../../../src/types/teamTrends").TeamTrends} TeamTrends */
/** @typedef {import("../../../src/types/teamTrends").TrendValue} TrendValue */
/** @typedef {import("../../../src/types/playerProfiles").PlayerProfiles} PlayerProfiles */
/** @typedef {import("../../../src/types/playerProfiles").PlayerProfile} PlayerProfile */
/** @typedef {import("../../../src/types/app").AppInfo} AppInfo */
/** @typedef {import("../../../src/types/records").RecordsBook} RecordsBook */
/** @typedef {import("../../../src/types/records").RecordEntry} RecordEntry */
/** @typedef {import("../../../src/types/records").RecordCategory} RecordCategory */
/** @typedef {import("../../../src/types/awards").SeasonAllAmericans} SeasonAllAmericans */
/** @typedef {import("../../../src/types/awards").AllAmerican} AllAmerican */
/** @typedef {import("../../../src/types/awards").SeasonPlayerAwards} SeasonPlayerAwards */
/** @typedef {import("../../../src/types/awards").RecognizedAllAmericans} RecognizedAllAmericans */
/** @typedef {import("../../../src/types/database").DatabaseStatus} DatabaseStatus */
/** @typedef {import("../../../src/types/opponents").Opponents} Opponents */
/** @typedef {import("../../../src/types/opponents").OpponentReport} OpponentReport */
/** @typedef {import("../../../src/types/opponents").OpponentMeeting} OpponentMeeting */
/** @typedef {import("../../../src/types/opponents").Series} Series */
/** @typedef {import("../../../src/types/opponents").RivalrySeries} RivalrySeries */

(() => {
  const win = /** @type {any} */ (window);
  const variant = win.__MOCK_VARIANT ?? "default";

  // ---------------------------------------------------------------- teams

  /** @returns {Team} */
  const T = (/** @type {number} */ id, /** @type {string} */ schoolName, /** @type {string | null} */ conference, nickname = "", abbreviation = "") => ({
    id,
    dynastyId: 1,
    schoolName,
    nickname: nickname || null,
    abbreviation: abbreviation || null,
    conference,
    fcs: false,
    replacedSchool: null,
  });
  const maryland = T(1, "Maryland", "Big Ten", "Terrapins", "UMD");
  const oregon = T(2, "Oregon", "Big Ten", "Ducks", "ORE");
  const byu = T(3, "BYU", "Big 12", "Cougars", "BYU");
  const ohioState = T(4, "Ohio State", "Big Ten", "Buckeyes", "OSU");
  const michigan = T(5, "Michigan", "Big Ten", "Wolverines", "MICH");
  const pennState = T(6, "Penn State", "Big Ten", "Nittany Lions", "PSU");
  const georgia = T(7, "Georgia", "SEC", "Bulldogs", "UGA");
  const texas = T(8, "Texas", "SEC", "Longhorns", "TEX");
  const rutgers = T(9, "Rutgers", "Big Ten", "Scarlet Knights", "RUTG");
  const iowa = T(10, "Iowa", "Big Ten", "Hawkeyes", "IOWA");
  const wisconsin = T(11, "Wisconsin", "Big Ten", "Badgers", "WIS");
  const virginia = T(12, "Virginia", "ACC", "Cavaliers", "UVA");
  const navy = T(13, "Navy", "American", "Midshipmen", "NAVY");
  const fcs = { ...T(14, "FCS", null), fcs: true };
  const illinois = T(15, "Illinois", "Big Ten", "Fighting Illini", "ILL");
  const teams = [maryland, oregon, byu, ohioState, michigan, pennState, georgia, texas, rutgers, iowa, wisconsin, virginia, navy, fcs, illinois]
    .sort((a, b) => a.schoolName.localeCompare(b.schoolName));

  /** Conference realignment: Texas left the Big 12 for the SEC going into 2027. */
  /** @type {Record<number, [number, string | null][]>} */
  const conferenceHistory = { [texas.id]: [[2026, "Big 12"], [2027, "SEC"]] };
  /** @returns {TeamConference} */
  const conferenceIn = (/** @type {Team} */ team, /** @type {number} */ year) => {
    const rows = conferenceHistory[team.id] ?? [];
    const at = (/** @type {number} */ y) => {
      const row = [...rows].reverse().find(([from]) => from <= y) ?? rows[0];
      return row ? row[1] : team.conference;
    };
    const moved = rows.slice(1).some(([from]) => from === year) && at(year - 1) !== at(year);
    return { teamId: team.id, conference: at(year), moved, previous: moved ? at(year - 1) : null };
  };

  /** @type {TeamAlias[]} */
  const aliases = [
    { id: 1, teamId: 1, alias: "TERPS" },
    { id: 2, teamId: 1, alias: "MARYLAND" },
  ];

  // ---------------------------------------------------------- the dynasty

  const coach = { id: 7, dynastyId: 1, firstName: "Cam", lastName: "Cosmic", archetype: "Offensive Guru", notes: null };
  /** @type {Season[]} */
  const seasons = [
    { id: 1, dynastyId: 1, year: 2026, dynastyYear: 1, hasWeek15: true },
    { id: 2, dynastyId: 1, year: 2027, dynastyYear: 2, hasWeek15: true },
  ];
  const seasonById = (/** @type {number} */ id) => seasons.find((s) => s.id === id) ?? seasons[0];
  /** @returns {SeasonDeletion} */
  const seasonDeletion = (/** @type {number} */ id) => ({
    season: seasonById(id),
    games: 13,
    rosterPlayers: 72,
    playersRemoved: 18,
    polls: 2,
    allAmericans: 3,
    playoff: true,
    seasonTotals: true,
    scoutedRosters: 2,
    jobChanges: [],
  });

  /** @type {CalendarWeek[]} */
  const calendar = [
    ...Array.from({ length: 16 }, (_, week) => ({ week, label: `Week ${week}`, kind: /** @type {const} */ ("regular_season") })),
    { week: 16, label: "Conference Championship", kind: "conference_championship" },
    ...[1, 2, 3, 4].map((n) => ({ week: 16 + n, label: `Bowl Week ${n}`, kind: /** @type {const} */ ("bowl") })),
  ];
  const label = (/** @type {number} */ week) => calendar.find((w) => w.week === week)?.label ?? `Week ${week}`;

  const stint = {
    id: 1, coachId: 7, teamId: 1, role: /** @type {const} */ ("head_coach"), startSeasonId: 1, startWeek: 0,
    endSeasonId: null, endWeek: null, endReason: null, startYear: 2026, endYear: null,
  };

  // ------------------------------------------------------------- schedules

  /**
   * A game from Maryland's side.
   * @param {number} id @param {Team} opponent @param {"home" | "away" | "neutral"} location
   * @param {number | null} us @param {number | null} them @param {Partial<ScheduleGame>} [extra]
   * @returns {ScheduleGame}
   */
  const G = (id, opponent, location, us, them, extra = {}) => ({
    id,
    opponent,
    location,
    phase: "regular_season",
    name: null,
    teamRank: null,
    opponentRank: null,
    teamScore: us,
    opponentScore: them,
    outcome: us === null || them === null ? null : us > them ? "win" : "loss",
    simulated: false,
    conferenceGame: !opponent.fcs && opponent.conference === maryland.conference,
    hasStats: false,
    hasPeriodScores: false,
    coached: true,
    ...extra,
  });

  /** @type {Record<number, Record<number, ScheduleGame>>} season id -> week -> game */
  const games = {
    1: {
      1: G(1, byu, "away", 31, 28, { teamRank: 22, opponentRank: 12, hasStats: true, hasPeriodScores: true }),
      2: G(2, fcs, "home", 52, 3),
      3: G(3, virginia, "home", 27, 17, { teamRank: 20 }),
      4: G(4, michigan, "away", 17, 24, { teamRank: 19, opponentRank: 8 }),
      5: G(5, rutgers, "home", 35, 10),
      7: G(6, iowa, "home", 20, 23),
      8: G(7, pennState, "away", 24, 31, { opponentRank: 11 }),
      9: G(8, wisconsin, "home", 28, 14),
      10: G(9, navy, "neutral", 38, 21, { name: "Baltimore Classic" }),
      11: G(10, ohioState, "home", 21, 35, { opponentRank: 3 }),
      12: G(11, oregon, "away", 34, 31, { teamRank: 24, opponentRank: 6, simulated: true }),
      13: G(12, illinois, "home", 31, 20, { teamRank: 21 }),
      18: G(13, byu, "neutral", 24, 31, { phase: "bowl", name: "Holiday Bowl", teamRank: 23, opponentRank: 18 }),
    },
    2: {
      1: G(21, georgia, "neutral", 21, 34, { name: "Aflac Kickoff Game", teamRank: 18, opponentRank: 2 }),
      2: G(22, fcs, "home", 45, 7),
      3: G(23, virginia, "away", null, null),
      4: G(24, pennState, "home", null, null, { opponentRank: 9 }),
    },
  };

  /** @returns {Schedule} */
  const schedule = (/** @type {number} */ seasonId) => {
    const byWeek = games[seasonId] ?? {};
    const played = Object.values(byWeek).filter((g) => g.coached);
    return {
      season: seasonById(seasonId),
      team: maryland,
      role: "head_coach",
      weeks: calendar.map((w) => ({ ...w, game: byWeek[w.week] ?? null })),
      wins: played.filter((g) => g.outcome === "win").length,
      losses: played.filter((g) => g.outcome === "loss").length,
    };
  };

  const allGames = () =>
    Object.entries(games).flatMap(([seasonId, byWeek]) =>
      Object.entries(byWeek).map(([week, game]) => ({ seasonId: Number(seasonId), week: Number(week), game })),
    );
  const record = () => {
    const coached = allGames().map((g) => g.game).filter((g) => g.coached);
    return { wins: coached.filter((g) => g.outcome === "win").length, losses: coached.filter((g) => g.outcome === "loss").length };
  };

  /** @returns {DynastySummary} */
  const summary = () => ({
    dynasty: { id: 1, name: "Terps", gameTitle: "College Football 26", startYear: 2026, createdAt: "2026-12-07T17:00:00Z", updatedAt: "2026-12-09T20:00:00Z" },
    coach,
    currentJob: { team: maryland, role: "head_coach", sinceYear: 2026 },
    seasonCount: seasons.length,
    latestSeasonYear: 2027,
    record: record(),
  });

  /** @returns {CareerJob} */
  const job = () => ({ stint, team: maryland, record: record() });

  /** @returns {Career} */
  const career = () => ({ coach, jobs: [job()], record: record(), lastChange: null });

  /** @returns {DynastyOverview} */
  const overview = () => ({
    coach,
    record: record(),
    jobs: [
      {
        job: job(),
        seasons: [
          { schedule: schedule(1), ranks: [{ teamSeasonId: 1, poll: "ap", moment: "final", rank: 23 }] },
          { schedule: schedule(2), ranks: [{ teamSeasonId: 2, poll: "ap", moment: "preseason", rank: 18 }] },
        ],
      },
    ],
  });

  // ------------------------------------------------------------ opponents

  /** The sample's rivalries, from `RIVALRIES` in `models/opponents.rs`. */
  const sampleRivalries = [{ name: "Crab Bowl Classic", rival: navy }];

  /** @returns {OpponentMeeting[]} Every game, oldest first, from the coach's side. */
  const meetings = () =>
    overview().jobs.flatMap((j) =>
      j.seasons.flatMap(({ schedule: s }) =>
        s.weeks.flatMap((w) =>
          w.game
            ? [{
                gameId: w.game.id, seasonId: s.season.id, year: s.season.year, week: w.week, weekLabel: w.label,
                team: maryland, role: /** @type {const} */ ("head_coach"), location: w.game.location, phase: w.game.phase,
                name: w.game.name, teamRank: w.game.teamRank, opponentRank: w.game.opponentRank,
                teamScore: w.game.teamScore, opponentScore: w.game.opponentScore, outcome: w.game.outcome,
                coached: w.game.coached, hasStats: w.game.hasStats,
              }]
            : [],
        ),
      ),
    );
  /** @returns {Series} Like `Series::from_meetings`. */
  const series = (/** @type {OpponentMeeting[]} */ list) => {
    const counted = list.filter((m) => m.coached && m.outcome);
    const wins = counted.filter((m) => m.outcome === "win");
    const losses = counted.filter((m) => m.outcome === "loss");
    const margin = (/** @type {OpponentMeeting} */ m) => Math.abs((m.teamScore ?? 0) - (m.opponentScore ?? 0));
    const widest = (/** @type {OpponentMeeting[]} */ ms) => ms.reduce((/** @type {OpponentMeeting | null} */ b, m) => (!b || margin(m) > margin(b) ? m : b), null);
    const last = counted[counted.length - 1] ?? null;
    let games = 0;
    for (const m of [...counted].reverse()) {
      if (m.outcome !== last?.outcome) break;
      games += 1;
    }
    let run = 0;
    let longest = 0;
    for (const m of counted) {
      run = m.outcome === "win" ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
    return {
      record: { wins: wins.length, losses: losses.length },
      pointsFor: counted.reduce((n, m) => n + (m.teamScore ?? 0), 0),
      pointsAgainst: counted.reduce((n, m) => n + (m.opponentScore ?? 0), 0),
      streak: last?.outcome ? { outcome: last.outcome, games } : null,
      longestWinStreak: longest,
      firstMeeting: counted[0] ?? null,
      lastMeeting: last,
      nextMeeting: list.find((m) => !m.outcome && m.coached) ?? null,
      biggestWin: widest(wins),
      biggestLoss: widest(losses),
    };
  };
  const meetingsWith = (/** @type {number} */ teamId) => meetings().filter((m) => {
    const game = allGames().find((g) => g.game.id === m.gameId);
    return game?.game.opponent.id === teamId;
  });
  /** @returns {RivalrySeries[]} */
  const rivalries = () =>
    sampleRivalries.map(({ name, rival }) => ({
      name, team: maryland, opponent: rival, opponentName: rival.schoolName, current: true, series: series(meetingsWith(rival.id)),
    }));
  /** @returns {Opponents} */
  const opponents = () => {
    const met = teams.filter((t) => meetingsWith(t.id).length > 0);
    const list = met.map((t) => ({
      opponent: t,
      series: series(meetingsWith(t.id)),
      meetings: meetingsWith(t.id).length,
      rivalries: sampleRivalries.filter((r) => r.rival.id === t.id).map((r) => r.name),
    }));
    const played = (/** @type {Series} */ s) => s.record.wins + s.record.losses;
    list.sort((a, b) => played(b.series) - played(a.series) || b.meetings - a.meetings || a.opponent.schoolName.localeCompare(b.opponent.schoolName));
    return { rivalries: rivalries(), opponents: list };
  };
  /** @returns {OpponentReport} */
  const opponentReport = (/** @type {number} */ teamId) => {
    const opponent = teams.find((t) => t.id === teamId) ?? byu;
    const list = meetingsWith(opponent.id);
    const s = series(list);
    const scouted = opponent === ohioState || opponent === oregon ? scoutedRoster(2, opponent.id) : null;
    return {
      opponent,
      series: s,
      meetings: list,
      bySchool: list.length > 0 ? [{ team: maryland, record: s.record }] : [],
      rivalries: rivalries().filter((r) => r.opponent?.id === opponent.id),
      averages: opponent === byu
        ? { games: 1, yardsFor: 428, yardsAgainst: 371, turnoverGames: 1, turnoverMargin: 1 }
        : { games: 0, yardsFor: null, yardsAgainst: null, turnoverGames: 0, turnoverMargin: null },
      scouting: scouted && { seasonId: 2, year: 2027, ratings: scouted.ratings, players: scouted.players.slice(0, 10), rosterSize: scouted.players.length },
    };
  };

  /** @returns {CareerDashboard} Worked out from the sample games, like `models/career_dashboard.rs`. */
  const careerDashboard = () => {
    /** @param {ScheduleGame[]} list @returns {WinLoss} */
    const tally = (list) => ({
      wins: list.filter((g) => g.outcome === "win").length,
      losses: list.filter((g) => g.outcome === "loss").length,
    });
    const coached = allGames().filter((g) => g.game.coached);
    const all = coached.map((g) => g.game);
    const where = (/** @type {(g: ScheduleGame) => boolean} */ test) => tally(all.filter(test));
    const overall = tally(all);
    const seasonLines = seasons.map((season) => {
      const list = coached.filter((g) => g.seasonId === season.id).map((g) => g.game);
      return {
        seasonId: season.id,
        year: season.year,
        team: maryland,
        role: /** @type {const} */ ("head_coach"),
        record: tally(list),
        conferenceRecord: tally(list.filter((g) => g.conferenceGame)),
        finalRank: season.id === 1 ? { teamSeasonId: 1, poll: /** @type {const} */ ("ap"), moment: /** @type {const} */ ("final"), rank: 23 } : null,
        conferenceTitle: false,
        nationalTitle: false,
        leftDuringSeason: false,
      };
    });
    return {
      coach,
      splits: {
        overall,
        conference: where((g) => g.conferenceGame),
        regularSeason: where((g) => g.phase === "regular_season"),
        conferenceChampionship: where((g) => g.phase === "conference_championship"),
        bowl: where((g) => g.phase === "bowl"),
        playoff: where((g) => g.phase === "playoff"),
        vsRanked: where((g) => g.opponentRank !== null),
        vsTop10: where((g) => g.opponentRank !== null && g.opponentRank <= 10),
        home: where((g) => g.location === "home"),
        away: where((g) => g.location === "away"),
        neutral: where((g) => g.location === "neutral"),
        ranksRecorded: all.some((g) => g.teamRank !== null || g.opponentRank !== null),
      },
      byRole: [{ role: "head_coach", seasons: seasons.length, record: overall, conferenceTitles: 0, nationalTitles: 0 }],
      bySchool: [
        { team: maryland, roles: ["head_coach"], firstYear: 2026, lastYear: null, seasons: seasons.length, record: overall, conferenceTitles: 0, nationalTitles: 0 },
      ],
      seasons: seasonLines,
      postseason: coached
        .filter((g) => g.game.phase !== "regular_season")
        .map(({ seasonId, game }) => ({
          gameId: game.id,
          year: seasonById(seasonId).year,
          team: maryland,
          role: /** @type {const} */ ("head_coach"),
          phase: game.phase,
          name: game.name,
          opponent: game.opponent,
          teamRank: game.teamRank,
          opponentRank: game.opponentRank,
          teamScore: game.teamScore,
          opponentScore: game.opponentScore,
          outcome: game.outcome,
        })),
    };
  };

  // ---------------------------------------------------------------- roster

  /** @returns {import("../../../src/types/recognition").RecognizedRoster} */
  /** @returns {AllAmerican} */
  const aa = (/** @type {number} */ id, /** @type {string} */ position, /** @type {string} */ name, /** @type {number | null} */ rank, /** @type {"FR" | "SO" | "JR" | "SR"} */ classYear, redshirted = false) => ({
    id, position, name, rank, classYear, redshirted,
  });
  /** @returns {SeasonAllAmericans} */
  const allAmericans = (/** @type {number} */ seasonId) => ({
    seasonId,
    team: maryland,
    // 2026's lists name roster players, so the Roster page's cards show award badges.
    lists: seasonId === 1 ? [
      { scope: "National", team: "second", rows: [aa(8, "HB", "Devin Brooks", 23, "SR")] },
      { scope: "Big Ten", team: "first", rows: [aa(9, "QB", "Marcus Hale", 23, "JR"), aa(10, "HB", "Devin Brooks", 23, "SR")] },
    ] : [
      {
        scope: "National",
        team: "first",
        rows: [
          aa(1, "QB", "Alex Lopez", 1, "FR", true),
          aa(2, "HB", "George Godleveske", 1, "SR"),
          aa(3, "WR", "Storm Turbin", 1, "JR", true),
          aa(4, "LT", "Raphael Boyd", 1, "JR", true),
          aa(5, "C", "Kevin Rourke", 1, "SR"),
        ],
      },
      {
        scope: "Big Ten",
        team: "freshman",
        rows: [aa(6, "QB", "Alex Lopez", 1, "FR", true), aa(7, "HB", "Lester Boren", 1, "FR", true)],
      },
    ],
  });
  /** @returns {RecognizedAllAmericans} */
  const recognizedAllAmericans = () => ({
    screens: [
      { name: "all-americans-1.png", screenType: null, imageHash: null, problem: null, earlierGameIds: [], readBefore: false, summary: { values: 60, fairlySure: 4, unclear: 1 } },
      { name: "all-americans-2.png", screenType: null, imageHash: null, problem: null, earlierGameIds: [], readBefore: false, summary: { values: 55, fairlySure: 2, unclear: 0 } },
    ],
    lists: [
      {
        scope: "National",
        scopeShown: "NATIONAL",
        team: "second",
        rows: [
          { row: { position: "DT", name: "Damion Beaver", rank: 1, classYear: "JR", redshirted: true }, schoolShown: "Maryland", schoolUnmatched: false, confidence: { position: 1, name: 0.99, school: 0.96, rank: 0.96, classYear: 0.99 }, issues: [] },
          { row: { position: "FS", name: "David Key", rank: 1, classYear: "JR", redshirted: true }, schoolShown: "Maryland", schoolUnmatched: false, confidence: { position: 1, name: 0.99, school: 0.97, rank: 0.97, classYear: 0.98 }, issues: [] },
          { row: { position: "K", name: "Jose Neighbors", rank: 1, classYear: "SR", redshirted: true }, schoolShown: "Mryland", schoolUnmatched: true, confidence: { position: 1, name: 0.99, classYear: 1 }, issues: [{ field: null, message: "The school \"Mryland\" didn't match a team. Remove this player unless they play for Maryland." }] },
        ],
        issues: [
          "all-americans-1.png: 9 players from other schools left out; only Maryland's players are kept.",
          "all-americans-2.png: 1 faded row (the list was still scrolling) couldn't be read. Add a screenshot that shows it clearly, or add the player by hand.",
        ],
      },
    ],
  });

  const recognizedRoster = () => ({
    screens: [
      { name: "roster-1.png", screenType: null, imageHash: null, problem: null, earlierGameIds: [], readBefore: false, summary: { values: 27, fairlySure: 1, unclear: 1 } },
      { name: "schedule.png", screenType: null, imageHash: null, problem: "This is the season schedule. Read it on the Schedule page.", earlierGameIds: [], readBefore: false, summary: null },
    ],
    // 2027 roster: Hale and Reed. "T.Okafor" is new.
    players: [
      { screenName: "M.Hale", firstName: "M", lastName: "Hale", player: { kind: "roster", playerId: 11 }, entry: { jerseyNumber: null, classYear: "SR", redshirting: false, redshirted: false, position: "QB", overall: 88, nil: 70, devTrait: "star" }, confidence: { name: 1, classYear: 1, position: 1, overall: 1, nil: 1, devTrait: 1 }, issues: [] },
      { screenName: "I.Reed", firstName: "I", lastName: "Reed", player: { kind: "roster", playerId: 16 }, entry: { jerseyNumber: null, classYear: "SO", redshirting: false, redshirted: false, position: "HB", overall: 77, nil: 10, devTrait: "impact" }, confidence: { name: 1, classYear: 0.94, position: 1, overall: 1, nil: 1, devTrait: 1 }, issues: [] },
      { screenName: "T.Okafor", firstName: "T", lastName: "Okafor", player: { kind: "none" }, entry: { jerseyNumber: null, classYear: "FR", redshirting: true, redshirted: false, position: "WR", overall: 64, nil: 0, devTrait: null }, confidence: { name: 1, classYear: 1, redshirting: 1, position: 1, overall: 0.82, nil: 1 }, issues: [{ field: "overall", message: "OVR: not read clearly: '64'." }, { field: "devTrait", message: "DEV: the dev trait icon wasn't recognized." }] },
    ],
    ratings: { overall: 86, offense: 88, defense: 83 },
    ratingsConfidence: { overall: 0.99, offense: 0.99, defense: 0.93 },
    issues: [],
  });

  // Other teams' rosters (Scouting page): Ohio State and Oregon in every season.
  /** @type {[string, "FR" | "SO" | "JR" | "SR", boolean, boolean, string, number][]} */
  const scoutedRows = [
    ["J.Carter", "SR", false, false, "QB", 94], ["D.Ellis", "JR", true, false, "LT", 92], ["M.Brooks", "SO", false, false, "WR", 91],
    ["K.Haynes", "JR", false, false, "REDG", 90], ["T.Wallace", "SR", true, false, "MIKE", 89], ["A.Price", "FR", false, false, "CB", 86],
    ["R.Simmons", "SO", true, false, "HB", 85], ["L.Grant", "FR", false, true, "FS", 78],
  ];
  /** @returns {ScoutedRoster} */
  const scoutedRoster = (/** @type {number} */ seasonId, /** @type {number} */ teamId) => {
    const team = teams.find((t) => t.id === teamId) ?? ohioState;
    const shift = team === ohioState ? 0 : 3;
    return {
      seasonId,
      team,
      ratings: { overall: 92 - shift, offense: 94 - shift, defense: 89 - shift },
      players: scoutedRows.map(([name, classYear, redshirted, redshirting, position, overall]) => ({
        name, classYear, redshirted, redshirting, position, overall: overall - shift,
      })),
    };
  };
  /** @returns {ScoutedRosterSummary[]} */
  const scoutedRosters = (/** @type {number} */ seasonId) =>
    [ohioState, oregon].map((t) => ({ team: t, ratings: scoutedRoster(seasonId, t.id).ratings, players: scoutedRows.length }));
  /** @returns {RecognizedScouting} */
  const recognizedScouting = () => ({
    screens: [
      { name: "rosters-1.png", screenType: null, imageHash: null, problem: null, earlierGameIds: [], readBefore: false, summary: { values: 45, fairlySure: 2, unclear: 1 } },
      { name: "rosters-2.png", screenType: null, imageHash: null, problem: "Shows your team, Maryland. Read your roster on the Roster page.", earlierGameIds: [], readBefore: false, summary: null },
    ],
    rosters: [{
      shownName: "PENN STATE",
      team: pennState,
      ratings: { overall: 88, offense: 86, defense: 90 },
      ratingsConfidence: { overall: 1, offense: 1, defense: 1 },
      players: [
        { player: { name: "B.Allen", classYear: "SR", redshirted: true, redshirting: false, position: "DT", overall: 91 }, confidence: { name: 1, classYear: 1, position: 1, overall: 1 }, issues: [] },
        { player: { name: "O.Washington", classYear: "FR", redshirted: false, redshirting: true, position: "HB", overall: 77 }, confidence: { name: 0.92, classYear: 1, redshirting: 1, position: 1, overall: 1 }, issues: [] },
        { player: { name: "D.Newcomb", classYear: "FR", redshirted: false, redshirting: true, position: "WR", overall: 77 }, confidence: { name: 1, classYear: 1, redshirting: 1, position: 1, overall: 0.86 }, issues: [{ field: "overall", message: "OVR: not read clearly: '77-'." }] },
      ],
      issues: [],
    }],
  });

  /** @returns {RosterEntry} */
  const P = (/** @type {number} */ playerId, /** @type {number} */ teamSeasonId, /** @type {string} */ firstName, /** @type {string} */ lastName, /** @type {string} */ position, /** @type {RosterEntry["classYear"]} */ classYear, jerseyNumber = 0, overall = 0, redshirted = false) => ({
    id: playerId * 10 + teamSeasonId,
    playerId,
    teamSeasonId,
    jerseyNumber: jerseyNumber || null,
    classYear,
    redshirting: false,
    redshirted,
    position,
    overall: overall || null,
    nil: overall >= 80 ? 40 : overall ? 10 : null,
    devTrait: overall >= 84 ? "star" : overall ? "normal" : null,
    firstName,
    lastName,
  });
  const roster2026 = [
    P(11, 1, "Marcus", "Hale", "QB", "JR", 7, 84),
    P(12, 1, "Devin", "Brooks", "HB", "SR", 1, 82),
    P(13, 1, "Jalen", "Price", "WR", "JR", 4, 80),
    P(14, 1, "Tyler", "Grant", "WR", "SR", 0, 78, true),
    P(15, 1, "Cole", "Avery", "TE", "SO", 88, 74),
    P(16, 1, "Isaiah", "Reed", "HB", "FR", 22, 70),
  ];
  const roster2027 = [P(11, 2, "Marcus", "Hale", "QB", "SR", 7, 87), P(16, 2, "Isaiah", "Reed", "HB", "SO", 22, 76)];

  /** @returns {SeasonRoster} */
  const roster = (/** @type {number} */ seasonId) =>
    seasonId === 2
      ? {
          season: seasonById(2),
          team: maryland,
          players: roster2027,
          returning: [13, 15].map((id) => {
            const last = /** @type {RosterEntry} */ (roster2026.find((p) => p.playerId === id));
            const up = /** @type {const} */ ({ FR: "SO", SO: "JR", JR: "SR", SR: "SR" });
            return {
              lastSeason: last,
              suggested: { jerseyNumber: last.jerseyNumber, classYear: last.classYear ? up[last.classYear] : null, redshirting: false, redshirted: last.redshirted, position: last.position, overall: null, nil: null, devTrait: last.devTrait },
            };
          }),
          ratings: { overall: 85, offense: 87, defense: 81 },
        }
      : {
          season: seasonById(1),
          team: maryland,
          players: roster2026,
          returning: [],
          ratings: { overall: 82, offense: 84, defense: 79 },
        };

  /** 2026's individual awards name roster players, so the Roster page's cards show trophies. @returns {SeasonPlayerAwards} */
  const playerAwards = (/** @type {number} */ seasonId) => ({
    seasonId,
    team: maryland,
    awards:
      seasonId === 1
        ? [
            { award: "heisman", playerId: 11, firstName: "Marcus", lastName: "Hale", position: "QB" },
            { award: "davey_obrien", playerId: 11, firstName: "Marcus", lastName: "Hale", position: "QB" },
            { award: "doak_walker", playerId: 12, firstName: "Devin", lastName: "Brooks", position: "HB" },
          ]
        : [],
  });

  // -------------------------------------------------------------- rankings

  const apWeek8 = [ohioState, georgia, oregon, texas, michigan, pennState, byu, iowa, wisconsin, navy, illinois, maryland];

  /** @returns {SeasonRankings} */
  const rankings = (/** @type {number} */ seasonId) => ({
    season: seasonById(seasonId),
    team: maryland,
    polls: [
      { poll: "ap", finalTop25: true },
      { poll: "cfp", finalTop25: false },
    ],
    teamRanks:
      seasonId === 1
        ? [
            { teamSeasonId: 1, poll: "ap", moment: "preseason", rank: null },
            { teamSeasonId: 1, poll: "ap", moment: "final", rank: 23 },
            { teamSeasonId: 1, poll: "cfp", moment: "final", rank: 24 },
          ]
        : [{ teamSeasonId: 2, poll: "ap", moment: "preseason", rank: 18 }],
    releases:
      seasonId === 1
        ? [
            // Maryland's climb, one partial Top 25 a week; Week 8 was read from the game with its points.
            ...[[1, 22], [2, 19], [3, 20], [4, 16], [5, 14], [6, 15], [7, 13]].map(([week, rank]) => ({
              id: 10 + week,
              seasonId: 1,
              poll: /** @type {const} */ ("ap"),
              week,
              entries: [{ rank, teamId: maryland.id }],
            })),
            {
              id: 1,
              seasonId: 1,
              poll: "ap",
              week: 8,
              entries: apWeek8.map((t, i) => ({
                rank: i + 1,
                teamId: t.id,
                points: 1525 - i * 61,
                firstPlaceVotes: i === 0 ? 52 : i === 1 ? 9 : null,
              })),
            },
            ...[[9, 11], [10, 9], [11, 12], [12, 10]].map(([week, rank]) => ({
              id: 20 + week,
              seasonId: 1,
              poll: /** @type {const} */ ("ap"),
              week,
              entries: [{ rank, teamId: maryland.id }],
            })),
            ...[[10, 14], [11, 15], [12, 13]].map(([week, rank]) => ({
              id: 30 + week,
              seasonId: 1,
              poll: /** @type {const} */ ("cfp"),
              week,
              entries: [{ rank, teamId: maryland.id }],
            })),
          ]
        : [],
  });

  /** What the Rankings page's reader returns: the Coaches poll table and the playoff bracket. @returns {RecognizedRankings} */
  const recognizedRankings = () => {
    const order = [ohioState, georgia, oregon, texas, michigan, pennState, byu, iowa, wisconsin, navy, illinois, maryland];
    const seeded = [ohioState, georgia, oregon, texas, pennState, michigan, byu, iowa, navy, wisconsin, illinois, virginia];
    const sure = { rank: 1, name: 0.99, points: 0.99 };
    return {
      screens: [
        { name: "coaches-1.png", screenType: null, imageHash: null, problem: null, earlierGameIds: [], readBefore: false, summary: { values: 36, fairlySure: 1, unclear: 1 } },
        { name: "bracket.png", screenType: null, imageHash: null, problem: null, earlierGameIds: [], readBefore: false, summary: { values: 34, fairlySure: 1, unclear: 0 } },
      ],
      polls: [
        {
          poll: "coaches",
          layout: "table",
          isFinal: false,
          seasonYear: null,
          issues: [],
          entries: order.map((t, i) => ({
            rank: i + 1,
            name: i === 9 ? "NAVY ST." : t.schoolName,
            teamId: i === 9 ? null : t.id,
            firstPlaceVotes: i === 0 ? 48 : i === 1 ? 13 : null,
            points: 1525 - i * 58,
            lastWeek: i === 11 ? null : Math.max(1, i + (i % 3)),
            record: `${8 - Math.floor(i / 4)}-${Math.floor(i / 4)}`,
            confidence: i === 6 ? { ...sure, points: 0.86 } : i === 3 ? { ...sure, name: 0.93 } : sure,
            issues: i === 6 ? ["Check the points."] : i === 9 ? ['No team named "NAVY ST." was found. Choose the team.'] : [],
          })),
        },
      ],
      bracket: {
        seasonYear: 2026,
        champion: "OHIO STATE",
        championTeamId: ohioState.id,
        issues: [],
        seeds: seeded.map((t, i) => ({
          seed: i + 1,
          name: t.schoolName.toUpperCase(),
          teamId: t.id,
          rank: i < 11 ? i + 1 : 16,
          automatic: [0, 1, 4, 11].includes(i),
          confidence: i === 0 ? { seed: 0.95, name: 1 } : { seed: 1, name: 1 },
        })),
        games: [
          { round: "first_round", slot: 1, teams: [{ seed: 8, score: 13 }, { seed: 9, score: 27 }], winnerSeed: 9, confidence: {} },
          { round: "first_round", slot: 2, teams: [{ seed: 5, score: 31 }, { seed: 12, score: 17 }], winnerSeed: 5, confidence: {} },
          { round: "quarterfinal", slot: 1, teams: [{ seed: 1, score: 38 }, { seed: 9, score: 20 }], winnerSeed: 1, confidence: {} },
        ],
      },
    };
  };

  /** @returns {Bracket} */
  const bracket = (/** @type {number} */ seasonId) => {
    if (seasonId !== 1) return { seeds: [], games: [] };
    const seeded = [ohioState, georgia, oregon, texas, pennState, michigan, byu, iowa, navy, wisconsin, illinois, virginia];
    const seeds = seeded.map((t, i) => ({ seed: i + 1, teamId: t.id }));
    const at = (/** @type {number} */ seed) => ({ teamId: seeded[seed - 1].id, seed });
    /** @type {BracketGame[]} */
    const bracketGames = [
      ...[[5, 12], [6, 11], [7, 10], [8, 9]].map(([a, b], i) => ({ round: /** @type {const} */ ("first_round"), slot: i + 1, teams: /** @type {[any, any]} */ ([at(a), at(b)]), result: null })),
      ...[1, 2, 3, 4].map((seed, i) => ({ round: /** @type {const} */ ("quarterfinal"), slot: i + 1, teams: /** @type {[any, any]} */ ([at(seed), null]), result: null })),
      ...[1, 2].map((slot) => ({ round: /** @type {const} */ ("semifinal"), slot, teams: /** @type {[null, null]} */ ([null, null]), result: null })),
      { round: "championship", slot: 1, teams: [null, null], result: null },
    ];
    bracketGames[0].result = { seasonId: 1, round: "first_round", slot: 1, winnerTeamId: pennState.id, winnerScore: 27, loserScore: 13, bowlName: null, gameId: null };
    return { seeds, games: bracketGames };
  };

  // ----------------------------------------------------------------- games

  /** @returns {TeamGameStats} */
  const stats = (/** @type {number} */ gameId, /** @type {number} */ teamId, /** @type {Partial<TeamGameStats>} */ values) => ({
    gameId, teamId,
    firstDowns: null, totalOffense: null, totalPlays: null, rushAttempts: null, rushYards: null, rushTds: null,
    completions: null, passAttempts: null, passTds: null, passingYards: null,
    thirdDownConversions: null, thirdDownAttempts: null, fourthDownConversions: null, fourthDownAttempts: null,
    twoPointConversions: null, twoPointAttempts: null, redZoneTds: null, redZoneFgs: null, redZonePct: null,
    turnovers: null, fumblesLost: null, interceptionsThrown: null, puntReturnYards: null, kickReturnYards: null,
    totalYards: null, punts: null, puntAverage: null, penalties: null, penaltyYards: null, timeOfPossessionSeconds: null,
    ...values,
  });

  /** @returns {GamePage} */
  const gamePage = (/** @type {number} */ gameId) => {
    const found = allGames().find((g) => g.game.id === gameId) ?? allGames()[0];
    const { game, seasonId, week } = found;
    const meetings = allGames()
      .filter((g) => g.game.opponent.id === game.opponent.id && g.game.id !== game.id)
      .map((g) => ({ year: seasonById(g.seasonId).year, weekLabel: label(g.week), team: maryland, game: g.game }));
    /** @type {GamePage} */
    const page = {
      season: seasonById(seasonId),
      week,
      weekLabel: label(week),
      team: maryland,
      game,
      status: game.outcome ? "final" : "scheduled",
      overtimePeriods: 0,
      teamPeriods: [],
      opponentPeriods: [],
      teamStats: null,
      opponentStats: null,
      passing: [],
      rushing: [],
      receiving: [],
      roster: seasonId === 2 ? roster2027 : roster2026,
      returning: roster(seasonId).returning,
      checks: [],
      meetings,
    };
    if (gameId !== 1) return page;

    // Game 1 has everything recorded.
    const periods = (/** @type {number} */ teamId, /** @type {number[]} */ points) => points.map((p, i) => ({ teamId, period: i + 1, points: p }));
    return {
      ...page,
      teamPeriods: periods(1, [7, 10, 7, 7]),
      opponentPeriods: periods(3, [0, 14, 7, 7]),
      teamStats: stats(1, 1, {
        firstDowns: 22, totalOffense: 412, totalPlays: 54, rushAttempts: 27, rushYards: 101, rushTds: 1,
        completions: 19, passAttempts: 27, passTds: 2, passingYards: 311,
        thirdDownConversions: 6, thirdDownAttempts: 12, fourthDownConversions: 1, fourthDownAttempts: 1,
        twoPointConversions: 0, twoPointAttempts: 0, redZoneTds: 3, redZoneFgs: 1, redZonePct: 100,
        turnovers: 1, fumblesLost: 0, interceptionsThrown: 1, puntReturnYards: 12, kickReturnYards: 45,
        totalYards: 469, punts: 3, puntAverage: 45.7, penalties: 4, penaltyYards: 35, timeOfPossessionSeconds: 1902,
      }),
      opponentStats: stats(1, 3, {
        firstDowns: 18, totalOffense: 356, totalPlays: 61, rushAttempts: 30, rushYards: 120, rushTds: 2,
        completions: 20, passAttempts: 31, passTds: 2, passingYards: 236, turnovers: 0, fumblesLost: 0,
        interceptionsThrown: 0, timeOfPossessionSeconds: 1698,
      }),
      passing: [
        { gameId: 1, teamId: 1, playerId: 11, rating: 162.4, yards: 311, tds: 2, interceptions: 1, long: 48, sacks: 2, completions: 18, attempts: 27 },
      ],
      rushing: [
        { gameId: 1, teamId: 1, playerId: 12, carries: 18, yards: 82, tds: 1, fumbles: 0, brokenTackles: 4, yardsAfterContact: 41, long: 23, runs20Plus: 1 },
        { gameId: 1, teamId: 1, playerId: 11, carries: 9, yards: 19, tds: 0, fumbles: 0, brokenTackles: 1, yardsAfterContact: 6, long: 9, runs20Plus: 0 },
      ],
      receiving: [
        { gameId: 1, teamId: 1, playerId: 13, receptions: 8, yards: 151, tds: 1, runAfterCatch: 62, long: 48, drops: 0 },
        { gameId: 1, teamId: 1, playerId: 14, receptions: 6, yards: 102, tds: 1, runAfterCatch: 31, long: 33, drops: 1 },
        { gameId: 1, teamId: 1, playerId: 15, receptions: 4, yards: 58, tds: 0, runAfterCatch: 20, long: 21, drops: 0 },
      ],
      checks: [
        {
          area: "passing",
          side: "team",
          field: "completions",
          message: "The players' completions add up to 18, but the box score shows 19. A player may be missing.",
        },
      ],
    };
  };

  // ------------------------------------------------------------------- app

  /** @type {AppInfo} */
  const appInfo = { name: "DynastyIQ", version: "0.4.0", dataDir: "C:\\Users\\you\\AppData\\Roaming\\DynastyIQ", logDir: "C:\\Users\\you\\AppData\\Roaming\\DynastyIQ\\logs", os: "windows", arch: "x86_64" };
  /** @type {DatabaseStatus} */
  const databaseStatus = {
    path: `${appInfo.dataDir}\\dynastyiq.db`,
    sizeBytes: 524288,
    schemaVersion: 3,
    backupsDir: `${appInfo.dataDir}\\backups`,
    backups: [{ fileName: "dynastyiq-2026-12-09-scheduled.db", kind: "scheduled", createdAt: "2026-12-09T08:00:00Z", sizeBytes: 520192 }],
    lastBackupAt: "2026-12-09T08:00:00Z",
  };

  // ------------------------------------------------------ read screenshots

  /**
   * Weeks 0 to 8 of a schedule screenshot: a bye, played games, a name that matched no team, and an unsure score.
   * @returns {RecognizedSchedule}
   */
  const recognizedSchedule = () => {
    /** @returns {RecognizedWeek} */
    const week = (/** @type {number} */ n, /** @type {Team | null} */ opponent, /** @type {"home" | "away"} */ location, /** @type {[number, number] | null} */ score, scoreConfidence = 0.99) => ({
      week: n,
      bye: opponent === null && n !== 6,
      opponentShown: opponent?.schoolName ?? (n === 6 ? "Wake Forrest" : null),
      phase: null,
      opponentId: opponent?.id ?? null,
      location,
      teamScore: score?.[0] ?? null,
      opponentScore: score?.[1] ?? null,
      confidence: opponent || n === 6 ? { opponentId: n === 6 ? 0.71 : 0.99, location: 1, score: scoreConfidence } : {},
      issues:
        n === 6
          ? [{ field: "opponentId", message: '"Wake Forrest" isn\'t a team in this dynasty. Pick the opponent, or add the name to its team on the Teams page.' }]
          : [],
    });
    return {
      screens: [
        { name: "Pasted screenshot 1.png", screenType: null, imageHash: "e".repeat(64), problem: null, earlierGameIds: [], readBefore: false, summary: { values: 24, fairlySure: 2, unclear: 1 } },
        { name: "passing.png", screenType: "passing", imageHash: "c".repeat(64), problem: "A game screen. Read it on that game's page.", earlierGameIds: [], readBefore: false, summary: null },
      ],
      weeks: [
        week(0, null, "home", null),
        week(1, oregon, "home", [49, 10]),
        week(2, iowa, "away", [65, 17]),
        week(3, rutgers, "home", [59, 9], 0.94),
        week(4, null, "home", null),
        week(5, pennState, "home", [70, 35]),
        week(6, null, "away", [73, 19]),
        week(7, michigan, "away", [63, 7], 0.95),
        week(8, wisconsin, "home", null),
      ],
      issues: [],
      teamNote: null,
      hasWeek15: true,
      summary: { values: 24, fairlySure: 2, unclear: 1 },
    };
  };

  /**
   * Season totals: 2026 is saved, 2027 is empty (read screenshots into it).
   * @returns {SeasonTotals}
   */
  // ------------------------------------------------ team efficiency profile

  /** @type {[string, string, string, EfficiencyUnit, number, number][]} Matches BENCHMARKS in team_efficiency.rs. */
  const benchmarks = [
    ["passing", "Passing efficiency", "Passing yards per attempt.", "yards", 5, 10],
    ["rushing", "Rushing efficiency", "Rushing yards per carry.", "yards", 2.5, 6.5],
    ["thirdDown", "Third-down efficiency", "Third downs converted, as a percentage of third-down attempts.", "percent", 25, 55],
    ["redZone", "Red-zone efficiency", "Red-zone trips that ended in a touchdown.", "percent", 40, 80],
    ["passDefense", "Passing defense", "Opponents' passing yards per attempt.", "yards", 10, 5],
    ["rushDefense", "Rushing defense", "Opponents' rushing yards per carry.", "yards", 6.5, 2.5],
    ["thirdDownDefense", "Third-down defense", "Opponents' third downs stopped, as a percentage of their attempts.", "percent", 45, 75],
    ["turnovers", "Turnover control", "Opponents' turnovers minus your own, per game.", "perGame", -1.5, 1.5],
  ];
  /** 2026: a balanced team; 2027 (four games in): better passing, a leakier run defense. */
  const efficiencyValues = {
    1: { games: 13, values: [7.6, 4.9, 43.1, 64.0, 6.8, 3.9, 61.5, 0.6] },
    2: { games: 4, values: [10.7, 4.2, 47.6, 71.4, 7.2, 5.1, 55.0, 1.25] },
  };
  /** Week labels as `models/calendar.rs` writes them. */
  const weekLabelOf = (/** @type {number} */ week) =>
    week <= 15 ? `Week ${week}` : week === 16 ? "Conference Championship" : `Bowl Week ${week - 16}`;
  /**
   * Each played game, scored on its own: the season's values nudged by the margin and a fixed wobble,
   * so wins sit top right and losses lower left. A few cells are left unrecorded.
   * @param {number} seasonId @param {number[]} values @returns {GameEfficiency[]}
   */
  const gameEfficiency = (seasonId, values) =>
    Object.entries(games[seasonId] ?? {})
      .filter(([, g]) => g.coached && g.teamScore !== null && g.opponentScore !== null)
      .map(([w, g], n) => {
        const week = Number(w);
        const margin = Math.max(-21, Math.min(21, /** @type {number} */ (g.teamScore) - /** @type {number} */ (g.opponentScore))) / 21;
        const wobble = (/** @type {number} */ i) => Math.sin(week * 2.3 + i * 1.7);
        return {
          gameId: g.id,
          week,
          weekLabel: weekLabelOf(week),
          opponent: g.opponent,
          teamScore: g.teamScore,
          opponentScore: g.opponentScore,
          yardsPerPlay: Math.round((6.1 + margin * 0.9 + wobble(9) * 1.2) * 10) / 10,
          yardsPerPlayAllowed: n === 5 ? null : Math.round((5.4 - margin * 0.7 + wobble(5) * 1.1) * 10) / 10,
          measures: benchmarks.map(([key, label, description, unit, worst, best], i) => {
            const spread = (best - worst) * 0.35;
            const recorded = !(i === 3 && n % 4 === 2) && !(n === 5 && i >= 4);
            const value = recorded ? values[i] + spread * (margin * 0.8 + wobble(i) * 0.6) : null;
            return {
              key,
              label,
              description,
              unit,
              value,
              score: value === null ? null : Math.min(100, Math.max(0, ((value - worst) / (best - worst)) * 100)),
              worst,
              best,
              games: recorded ? 1 : 0,
            };
          }),
        };
      });
  /** Mirrors `DEFINITIONS` in `models/advanced_efficiency.rs`: key, group, label, description, unit, higher is better, ours, theirs. */
  const advancedEfficiency = (/** @type {number} */ seasonId, /** @type {number} */ games) => {
    /** @type {[string, AdvancedGroup, string, string, AdvancedUnit, boolean | null, number, number][]} */
    const rows = [
      ["pointsPerPlay", "scoring", "Points per play", "Points scored over offensive plays.", "hundredths", true, 0.49, 0.29],
      ["yardsPerPoint", "scoring", "Yards per point", "Total yards over points scored. Fewer yards needed for each point is better.", "tenths", false, 12.9, 17.2],
      ["firstDownRate", "scoring", "First-down rate", "First downs, as a percentage of offensive plays.", "percent", true, 33.1, 27.4],
      ["redZoneScoring", "scoring", "Red-zone scoring", "Red-zone trips that ended in a touchdown or a field goal.", "percent", true, 88.2, 79.5],
      ["fourthDown", "scoring", "Fourth-down conversions", "Fourth downs converted, as a percentage of fourth-down attempts.", "percent", true, 61.5, 38.5],
      ["giveawayRate", "ballSecurity", "Giveaways per 100 plays", "Fumbles lost and interceptions thrown for every 100 offensive plays.", "tenths", false, 1.4, 2.3],
      ["pointsPerPossessionMinute", "possession", "Points per minute of possession", "Points scored over minutes with the ball.", "hundredths", true, 1.12, 0.67],
      ["yardsPerPossessionMinute", "possession", "Yards per minute of possession", "Total yards over minutes with the ball.", "tenths", true, 14.6, 11.4],
      ["tempo", "possession", "Plays per minute of possession", "Offensive plays over minutes with the ball: the tempo, a style more than a strength.", "hundredths", null, 2.3, 2.21],
      ["returnYards", "fieldPosition", "Return yards per game", "Punt and kickoff return yards per game.", "tenths", true, 71.3, 58.0],
      ["penaltyYards", "fieldPosition", "Penalty yards per game", "Yards lost to penalties per game.", "tenths", false, 48.5, 55.2],
    ];
    const shift = seasonId === 1 ? 0.9 : 1;
    return rows.map(([key, group, label, description, unit, higherIsBetter, ours, theirs]) => ({
      key,
      group,
      label,
      description,
      unit,
      higherIsBetter,
      value: ours * shift,
      games,
      allowed: theirs,
      allowedGames: games,
    }));
  };
  const teamEfficiency = (/** @type {number} */ seasonId) => {
    const season = seasonById(seasonId);
    const { games, values } = efficiencyValues[/** @type {1 | 2} */ (season.id)] ?? efficiencyValues[1];
    /** @type {TeamEfficiency} */
    const profile = {
      seasonId: season.id,
      year: season.year,
      team: maryland,
      games,
      measures: benchmarks.map(([key, label, description, unit, worst, best], i) => ({
        key,
        label,
        description,
        unit,
        value: values[i],
        score: Math.min(100, Math.max(0, ((values[i] - worst) / (best - worst)) * 100)),
        worst,
        best,
        games,
      })),
      byGame: gameEfficiency(season.id, values),
      typicalYardsPerPlay: 5.8,
      advanced: advancedEfficiency(season.id, games),
    };
    return profile;
  };

  // ----------------------------------------------------------- team trends

  /** @returns {TrendValue} */
  const fromGames = (/** @type {number} */ value) => ({ value, games: 13, source: "games" });
  /** @returns {TrendValue} */
  const fromTotals = (/** @type {number} */ value) => ({ value, games: 14, source: "seasonTotals" });
  /** @returns {TeamTrends} */
  const teamTrends = () => ({
    seasons: [
      {
        seasonId: 1,
        year: 2026,
        team: maryland,
        wins: 8,
        losses: 5,
        points: fromGames(27.4),
        pointsAllowed: fromGames(24.1),
        yards: fromGames(398.2),
        yardsAllowed: fromGames(372.6),
        passYards: fromGames(241.5),
        rushYards: fromGames(156.7),
        turnoverMargin: fromGames(-0.31),
      },
      {
        seasonId: 2,
        year: 2027,
        team: maryland,
        wins: 11,
        losses: 3,
        points: fromTotals(34.9),
        pointsAllowed: fromTotals(19.3),
        yards: fromTotals(451.8),
        yardsAllowed: fromTotals(331.4),
        passYards: fromTotals(268.2),
        rushYards: fromTotals(183.6),
        turnoverMargin: fromTotals(0.71),
      },
    ],
  });

  // ------------------------------------------------------- situations

  /** @type {(made: number, attempts: number, games: number) => import("../../../src/types/situations").Conversions} */
  const conv = (made, attempts, games) => ({ made, attempts, games });
  /** @type {(kind: import("../../../src/types/situations").SplitKind, w: number, l: number, pf: number, pa: number, ypp: number, yppa: number, third: number, to: number) => import("../../../src/types/situations").SplitLine} */
  const split = (kind, w, l, pf, pa, ypp, yppa, third, to) => ({
    kind, record: { wins: w, losses: l }, points: pf, pointsAllowed: pa, yardsPerPlay: ypp,
    yardsPerPlayAllowed: yppa, thirdDown: third, turnoverMargin: to, boxScores: w + l,
  });
  /** @type {(seasonId: number) => import("../../../src/types/situations").SeasonSituations} */
  const situations = (seasonId) => {
    const year = seasonId === 1 ? 2026 : 2027;
    return {
      seasonId, year, team: maryland, games: 13, ranksRecorded: true,
      splits: [
        split("all", 8, 5, 27.4, 24.1, 5.9, 5.6, 41.2, -0.31),
        split("home", 5, 2, 31.6, 20.4, 6.3, 5.2, 44.8, 0.43),
        split("away", 3, 2, 22.0, 27.8, 5.4, 6.0, 37.5, -1.2),
        split("neutral", 0, 1, 23.0, 31.0, 5.5, 6.4, 35.7, -1),
        split("conference", 5, 4, 25.1, 25.9, 5.7, 5.8, 39.9, -0.56),
        split("nonConference", 3, 1, 32.5, 20.0, 6.4, 5.0, 44.0, 0.25),
        split("vsRanked", 1, 3, 20.3, 30.5, 5.1, 6.5, 33.3, -1.5),
        split("vsTop10", 0, 2, 17.0, 34.5, 4.8, 6.9, 30.8, -2),
        split("vsUnranked", 7, 2, 30.6, 21.2, 6.2, 5.2, 44.6, 0.22),
        split("close", 4, 2, 24.5, 22.2, 5.8, 5.7, 40.1, 0.17),
        split("clear", 2, 1, 27.7, 21.3, 5.9, 5.5, 41.0, 0.33),
        split("blowout", 2, 2, 31.8, 29.5, 6.2, 5.6, 42.5, -0.5),
        split("overtime", 1, 0, 34.0, 31.0, 5.9, 5.8, 45.5, 1),
        split("postseason", 0, 1, 23.0, 31.0, 5.5, 6.4, 35.7, -1),
      ],
      periods: [
        { label: "Q1", points: 6.2, pointsAllowed: 4.9, games: 12 },
        { label: "Q2", points: 8.8, pointsAllowed: 7.1, games: 12 },
        { label: "Q3", points: 5.0, pointsAllowed: 6.4, games: 12 },
        { label: "Q4", points: 6.9, pointsAllowed: 5.2, games: 12 },
        { label: "OT", points: 6, pointsAllowed: 3, games: 1 },
      ],
      standings: [
        { moment: "halftime", standing: "leading", record: { wins: 6, losses: 1 } },
        { moment: "halftime", standing: "tied", record: { wins: 1, losses: 0 } },
        { moment: "halftime", standing: "trailing", record: { wins: 1, losses: 3 } },
        { moment: "afterThird", standing: "leading", record: { wins: 7, losses: 1 } },
        { moment: "afterThird", standing: "tied", record: { wins: 0, losses: 0 } },
        { moment: "afterThird", standing: "trailing", record: { wins: 1, losses: 3 } },
      ],
      downs: {
        thirdDown: conv(68, 165, 12), fourthDown: conv(9, 16, 12), twoPoint: conv(2, 3, 12),
        thirdDownAllowed: conv(61, 158, 12), fourthDownAllowed: conv(6, 13, 12), twoPointAllowed: conv(1, 2, 12),
      },
      closeMargin: 7,
      blowoutMargin: 15,
    };
  };
  /** @type {(seasonId: number, year: number, rush: number, pass: number, ry: number, py: number, tempo: number, top: number) => import("../../../src/types/situations").SeasonIdentity} */
  const identitySeason = (seasonId, year, rush, pass, ry, py, tempo, top) => {
    const share = (rush / (rush + pass)) * 100;
    return {
      seasonId, year, team: maryland, games: 12, rushPlays: rush, passPlays: pass, rushYards: ry, passYards: py,
      rushTds: 18, passTds: 24, runShare: share, runYardShare: (ry / (ry + py)) * 100, yardsPerCarry: ry / rush,
      yardsPerAttempt: py / pass, playsPerGame: (rush + pass) / 12, possessionSeconds: top,
      style: share >= 55 ? "runFirst" : share <= 45 ? "passFirst" : "balanced",
    };
  };
  const offensiveIdentity = () => ({
    seasons: [identitySeason(1, 2026, 402, 418, 1880, 2898, 68.3, 1742), identitySeason(2, 2027, 486, 371, 2570, 3220, 71.4, 1863)],
    runFirstShare: 55,
    passFirstShare: 45,
  });

  // ------------------------------------------------------- player profiles

  /** @type {Record<string, [string, string, string, EfficiencyUnit, number, number][]>} Matches the benchmarks in player_profiles.rs. */
  const playerBenchmarks = {
    quarterbacks: [
      ["completion", "Completion %", "Completions, as a percentage of pass attempts.", "percent", 50, 72],
      ["yardsPerAttempt", "Yards per attempt", "Passing yards per pass attempt.", "yards", 5, 10],
      ["tdRate", "TD rate", "Touchdown passes, as a percentage of pass attempts.", "percent", 2, 9],
      ["intRate", "Interception rate", "Interceptions thrown, as a percentage of pass attempts. Fewer is better.", "percent", 4, 0.5],
      ["passerRating", "Passer rating", "The NCAA passer efficiency rating, worked out from completions, yards, touchdowns, and interceptions per attempt.", "rating", 100, 190],
    ],
    runningBacks: [
      ["yardsPerCarry", "Yards per carry", "Rushing yards per carry.", "yards", 3, 7],
      ["yardsAfterContact", "Yards after contact", "Yards after contact per carry.", "yards", 1.5, 4.5],
      ["brokenTackles", "Broken tackles", "Broken tackles per carry.", "rate", 0.05, 0.35],
      ["explosiveRuns", "Explosive runs", "Runs of 20 yards or more, as a percentage of carries.", "percent", 1, 8],
      ["ballSecurity", "Ball security", "Fumbles, as a percentage of carries, from game lines (season totals don't list fumbles). Fewer is better.", "percent", 2.5, 0],
    ],
    receivers: [
      ["yardsPerReception", "Yards per reception", "Receiving yards per catch.", "yards", 8, 18],
      ["racAverage", "RAC average", "Yards after the catch per catch.", "yards", 2, 8],
      ["tdRate", "TD rate", "Touchdown catches, as a percentage of catches.", "percent", 2, 15],
      ["dropRate", "Drop rate", "Drops, as a percentage of catches plus drops (targets aren't recorded). Fewer is better.", "percent", 12, 0],
      ["production", "Receiving production", "Receiving yards per game played.", "yards", 10, 110],
    ],
  };
  /**
   * A player's profile from five values; `games` is the game lines used, 0 when from season totals
   * (ball security always comes from game lines). A null value wasn't recorded.
   * @param {keyof typeof playerBenchmarks} kind @param {RosterEntry} who @param {number} volume
   * @param {(number | null)[]} values @param {number} games @returns {PlayerProfile}
   */
  const playerProfile = (kind, who, volume, values, games) => ({
    playerId: who.playerId,
    firstName: who.firstName,
    lastName: who.lastName,
    position: who.position,
    volume,
    measures: playerBenchmarks[kind].map(([key, label, description, unit, worst, best], i) => {
      const value = values[i];
      const fromSeasonTotals = games === 0 && key !== "ballSecurity";
      return {
        key,
        label,
        description,
        unit,
        value,
        score: value === null ? null : Math.min(100, Math.max(0, ((value - worst) / (best - worst)) * 100)),
        worst,
        best,
        games: fromSeasonTotals ? 0 : games || 13,
        fromSeasonTotals,
      };
    }),
  });
  const byId = (/** @type {RosterEntry[]} */ list, /** @type {number} */ id) =>
    /** @type {RosterEntry} */ (list.find((p) => p.playerId === id));
  /**
   * 2026 comes from the saved season totals; 2027 (four games in) from game lines, with Hale past
   * the top of the yards-per-attempt scale.
   * @returns {PlayerProfiles}
   */
  const playerProfiles = (/** @type {number} */ seasonId) => {
    const season = seasonById(seasonId);
    if (season.id === 2) {
      const r = roster2027;
      return {
        seasonId: 2,
        year: season.year,
        team: maryland,
        quarterbacks: [playerProfile("quarterbacks", byId(r, 11), 118, [69.5, 10.7, 8.5, 0.8, 192.4], 4)],
        runningBacks: [
          playerProfile("runningBacks", byId(r, 16), 71, [5.8, 3.4, 0.21, 5.6, 1.4], 4),
          playerProfile("runningBacks", byId(r, 11), 14, [4.1, 1.9, 0.07, 0, 0], 3),
        ],
        receivers: [],
      };
    }
    const r = roster2026;
    return {
      seasonId: 1,
      year: season.year,
      team: maryland,
      quarterbacks: [playerProfile("quarterbacks", byId(r, 11), 402, [66.7, 8.5, 7.7, 2.2, 158.3], 0)],
      runningBacks: [
        playerProfile("runningBacks", byId(r, 12), 221, [6.4, 3.2, 0.14, 4.1, 0.9], 0),
        playerProfile("runningBacks", byId(r, 16), 88, [5.8, 2.6, 0.09, 2.3, null], 0),
      ],
      receivers: [
        playerProfile("receivers", byId(r, 13), 71, [15.8, 5.7, 15.5, 4.1, 86.3], 0),
        playerProfile("receivers", byId(r, 15), 34, [11.2, 4.4, 8.8, 8.1, 29.3], 11),
        playerProfile("receivers", byId(r, 14), 29, [13.1, 3.9, 6.9, 3.3, 31.7], 12),
      ],
    };
  };

  /** @returns {import("../../../src/types/nationalRanks").NationalRanks} */
  const nationalRanks = (/** @type {number} */ seasonId) => ({
    seasonId,
    team: maryland,
    ranks:
      seasonId === 1
        ? [
            { playerId: 11, stat: "passing_yards", rank: 9 },
            { playerId: 11, stat: "passing_tds", rank: 6 },
            { playerId: 12, stat: "rushing_yards", rank: 14 },
            { playerId: 16, stat: "rushing_yards", rank: 118 },
            { playerId: 12, stat: "rushing_tds", rank: 5 },
            { playerId: 13, stat: "receptions", rank: 31 },
            { playerId: 13, stat: "receiving_yards", rank: 22 },
          ]
        : [],
  });
  /** @returns {import("../../../src/types/nationalRanks").RecognizedNationalRanks} */
  const recognizedNationalRanks = () => ({
    screens: [
      { name: "national-passing.png", screenType: null, imageHash: null, problem: null, earlierGameIds: [], readBefore: false, summary: { values: 132, fairlySure: 2, unclear: 1 } },
      { name: "maryland-rushing.png", screenType: null, imageHash: null, problem: "Shows one team's players, not the country's. Switch the table to National, or read it on the Season stats page's Team totals tab.", earlierGameIds: [], readBefore: false, summary: null },
    ],
    stats: ["passing_yards"],
    ranks: [
      { stat: "passing_yards", rank: 4, screenName: "M.Hale", position: "QB", player: { kind: "roster", playerId: 11 }, value: 4901, issues: ["Your saved totals show 3410 passing yards, not 4901. Check this is your player."] },
    ],
    notes: ["Ranks are counted from the top row of each list. If a screenshot didn't start at No. 1, add one that does."],
  });
  const seasonTotals = (/** @type {number} */ seasonId) => {
    const none = {
      games: null, points: null, totalYards: null, passYards: null, passTds: null, rushYards: null, rushTds: null,
      firstDowns: null, pointsAllowed: null, yardsAllowed: null, passYardsAllowed: null, rushYardsAllowed: null,
      sacks: null, interceptionsThrown: null, fumblesLost: null, interceptions: null, fumblesRecovered: null,
    };
    const saved = {
      games: 13, points: 482, totalYards: 6120, passYards: 3410, passTds: 31, rushYards: 2710, rushTds: 28,
      firstDowns: 301, pointsAllowed: 243, yardsAllowed: 4420, passYardsAllowed: 2870, rushYardsAllowed: 1550,
      sacks: 38, interceptionsThrown: 9, fumblesLost: 6, interceptions: 14, fumblesRecovered: 9,
    };
    const noLines = { passing: [], rushing: [], receiving: [], defense: [] };
    const players = {
      passing: [{ playerId: 11, values: { games: 13, completions: 268, attempts: 402, yards: 3410, tds: 31, interceptions: 9 } }],
      rushing: [
        { playerId: 12, values: { games: 13, carries: 221, yards: 1404, tds: 17, runs20Plus: 9, brokenTackles: 31, yardsAfterContact: 702, long: 71 } },
        { playerId: 16, values: { games: 12, carries: 88, yards: 512, tds: 6, runs20Plus: 2, brokenTackles: 8, yardsAfterContact: 230, long: 34 } },
      ],
      receiving: [
        { playerId: 13, values: { games: 13, receptions: 71, yards: 1122, tds: 11, long: 66, runAfterCatch: 402, drops: 3 } },
        { playerId: 14, values: { games: 13, receptions: 29, yards: 380, tds: 4, long: 41, runAfterCatch: 113, drops: 1 } },
        { playerId: 15, values: { games: 12, receptions: 34, yards: 381, tds: 3, long: 28, runAfterCatch: 150, drops: 3 } },
        { playerId: 12, values: { games: 13, receptions: 22, yards: 164, tds: 1, long: 19, runAfterCatch: 170, drops: 0 } },
        { playerId: 16, values: { games: 12, receptions: 6, yards: 41, tds: 0, long: 12, runAfterCatch: 40, drops: 0 } },
      ],
      defense: [],
    };
    // 2027's game lines so far, for the season-by-season shares.
    const gameTotals2027 = {
      ...noLines,
      rushing: [
        { playerId: 16, values: { games: 4, carries: 78, yards: 461, tds: 6 } },
        { playerId: 11, values: { games: 4, carries: 21, yards: 88, tds: 1 } },
      ],
      receiving: [{ playerId: 16, values: { games: 4, receptions: 9, yards: 74, tds: 1 } }],
    };
    // Week 1's lines, so the season totals have something to be compared with.
    const gameTotals = {
      ...noLines,
      passing: [{ playerId: 11, values: { games: 1, completions: 21, attempts: 32, yards: 287, tds: 2, interceptions: 1 } }],
    };
    const r = roster(seasonId);
    return {
      seasonId,
      team: maryland,
      stats: seasonId === 1 ? saved : none,
      players: seasonId === 1 ? players : noLines,
      gameTotals: seasonId === 1 ? gameTotals : gameTotals2027,
      teamGameTotals:
        seasonId === 1
          ? { ...none, games: 12, points: 431, totalYards: 5580, passYards: 3105, passTds: 28, rushYards: 2475, rushTds: 25, firstDowns: 274, pointsAllowed: 221, yardsAllowed: 4050, passYardsAllowed: 2640, rushYardsAllowed: 1410, interceptionsThrown: 8, fumblesLost: 5, interceptions: 13, fumblesRecovered: 8 }
          : { ...none, games: 4, points: 131, totalYards: 1720, passYards: 1010, passTds: 9, rushYards: 710, rushTds: 8, pointsAllowed: 66 },
      roster: r.players,
      returning: r.returning,
    };
  };

  /**
   * Maryland's row of the Offense and Turnovers tables, with an unclear value and a total that doesn't add up.
   * @returns {RecognizedSeasonTotals}
   */
  const recognizedSeasonTotals = () => ({
    screens: [
      { name: "Pasted screenshot 1.png", screenType: null, imageHash: "f".repeat(64), problem: null, earlierGameIds: [], readBefore: false, summary: { values: 8, fairlySure: 1, unclear: 0 } },
      { name: "Pasted screenshot 2.png", screenType: null, imageHash: "g".repeat(64), problem: null, earlierGameIds: [], readBefore: false, summary: { values: 5, fairlySure: 0, unclear: 1 } },
      { name: "defense.png", screenType: null, imageHash: "h".repeat(64), problem: "Maryland's row isn't on this screenshot. Scroll the table until it shows, then take the screenshot again.", earlierGameIds: [], readBefore: false, summary: null },
    ],
    stats: { games: 11, points: 739, totalYards: 6234, passYards: 2967, passTds: 39, rushYards: 3267, rushTds: 55, firstDowns: 268, interceptionsThrown: 5, fumblesLost: 0, interceptions: 10, fumblesRecovered: 6 },
    confidence: { games: 0.99, points: 0.99, totalYards: 0.99, passYards: 0.94, passTds: 0.99, rushYards: 0.99, rushTds: 0.99, firstDowns: 0.99, interceptionsThrown: 0.99, fumblesLost: 0.62, interceptions: 0.99, fumblesRecovered: 0.99 },
    issues: [
      { field: "fumblesLost", message: "Turnovers: FUM LOST: not read clearly: '0'." },
      { field: null, message: "Turnovers: Takeaways should be interceptions plus fumbles recovered (17 shown, 16 added up)." },
    ],
    // 2027 roster: Hale and Reed. Price is on 2026's only; "K.Okafor" is nobody.
    players: {
      passing: [
        { screenName: "M.Hale", player: { kind: "roster", playerId: 11 }, values: { games: 11, completions: 145, attempts: 193, yards: 2822, tds: 36, interceptions: 4 }, issues: [{ field: "yards", message: "YARDS: not read clearly: '2,822'." }], confidence: { games: 0.99, completions: 0.99, attempts: 0.99, yards: 0.81, tds: 0.99, interceptions: 0.95 } },
      ],
      rushing: [
        { screenName: "I.Reed", player: { kind: "roster", playerId: 16 }, values: { games: 11, carries: 148, yards: 2241, tds: 37, runs20Plus: 34, brokenTackles: 11, yardsAfterContact: 260, long: 80 }, issues: [], confidence: { games: 0.99, carries: 0.99, yards: 0.99 } },
      ],
      receiving: [
        { screenName: "J.Price", player: { kind: "returning", playerId: 13 }, values: { games: 11, receptions: 51, yards: 1115, tds: 14, long: 77, runAfterCatch: 503, drops: 0 }, issues: [], confidence: {} },
      ],
      defense: [
        { screenName: "K.Okafor", player: { kind: "none" }, values: { games: 11, solo: 44, assists: 39, tacklesForLoss: 5, sacks: 0.5, interceptions: 0, interceptionYards: 0, interceptionLong: 0 }, issues: [], confidence: { sacks: 0.84 } },
      ],
    },
  });

  /** @returns {RecognizedGame} */
  const recognized = () => ({
    screens: [
      { name: "box-score-1.png", screenType: "box_score", imageHash: "a".repeat(64), problem: null, earlierGameIds: [], readBefore: false, summary: { values: 34, fairlySure: 2, unclear: 1 } },
      { name: "box-score-2.png", screenType: "box_score", imageHash: "b".repeat(64), problem: null, earlierGameIds: [], readBefore: false, summary: { values: 30, fairlySure: 0, unclear: 0 } },
      { name: "passing.png", screenType: "passing", imageHash: "c".repeat(64), problem: null, earlierGameIds: [], readBefore: false, summary: { values: 8, fairlySure: 1, unclear: 0 } },
      { name: "team-menu.png", screenType: null, imageHash: "d".repeat(64), problem: "Not a recognized post-game statistics screen.", earlierGameIds: [], readBefore: false, summary: null },
    ],
    boxScore: {
      teamScore: 34,
      opponentScore: 17,
      teamPeriods: [7, 10, 7, 10],
      opponentPeriods: [3, 7, 0, null],
      teamRank: 8,
      opponentRank: null,
      team: stats(23, maryland.id, {
        firstDowns: 24, totalOffense: 488, totalPlays: 66, rushAttempts: 34, rushYards: 201, rushTds: 2, completions: 21,
        passAttempts: 32, passTds: 2, passingYards: 287, thirdDownConversions: 7, thirdDownAttempts: 12, turnovers: 1,
        fumblesLost: 0, interceptionsThrown: 1, puntReturnYards: 12, kickReturnYards: 44, totalYards: 544, punts: 3,
        puntAverage: 44.3, penalties: 4, penaltyYards: 35, timeOfPossessionSeconds: 1932,
      }),
      opponent: stats(23, virginia.id, {
        firstDowns: 15, totalOffense: 301, totalPlays: 58, rushAttempts: 26, rushYards: 98, rushTds: 1, completions: null,
        passAttempts: null, passTds: null, passingYards: 203, turnovers: 2, totalYards: 389, punts: 6, puntAverage: 41.0,
        penalties: 7, penaltyYards: 60, timeOfPossessionSeconds: 1668,
      }),
      teamConfidence: {
        score: 0.9998, periods: [0.9999, 0.9991, 0.9312, 0.9999],
        stats: { firstDowns: 0.9999, totalOffense: 0.8706, totalPlays: 0.9534, rushAttempts: 0.9999, rushYards: 0.9999, rushTds: 0.9999, passingYards: 0.9612 },
      },
      opponentConfidence: { score: 0.9999, periods: [0.9999, 0.9999, 0.9999, null], stats: { firstDowns: 0.9999, totalYards: 0.9431 } },
    },
    issues: [
      { area: "score", side: "opponent", field: null, message: "A period score was not found." },
      { area: "box_score", side: "opponent", field: "completions", message: "No value found for Comp - Att - TDs." },
      { area: "box_score", side: "team", field: "totalOffense", message: "Total Offense: not read clearly: '488'." },
    ],
    sideNote: null,
    // 2027 roster: Hale and Reed. Price is on 2026's only; "K.Okafor" is nobody.
    players: {
      passing: [
        { screenName: "M.Hale", player: { kind: "roster", playerId: 11 }, values: { rating: 158.2, yards: 287, tds: 2, interceptions: 1, long: 54, sacks: 2, completions: 21, attempts: 32 }, issues: [], confidence: { rating: 0.9472, yards: 0.9999, tds: 0.9999 } },
      ],
      rushing: [
        { screenName: "I.Reed", player: { kind: "roster", playerId: 16 }, values: { carries: 22, yards: 141, tds: 2, fumbles: 0, brokenTackles: 5, yardsAfterContact: null, long: 38, runs20Plus: 2 }, issues: [{ field: "yardsAfterContact", message: "YAC value not found." }], confidence: {} },
        { screenName: "M.Hale", player: { kind: "roster", playerId: 11 }, values: { carries: 6, yards: 41, tds: 0, fumbles: 0, brokenTackles: 1, yardsAfterContact: 12, long: 15, runs20Plus: 0 }, issues: [], confidence: {} },
      ],
      receiving: [
        { screenName: "J.Price", player: { kind: "returning", playerId: 13 }, values: { receptions: 7, yards: 112, tds: 1, runAfterCatch: 40, long: 44, drops: 0 }, issues: [], confidence: {} },
        { screenName: "K.Okafor", player: { kind: "none" }, values: { receptions: 4, yards: 61, tds: 1, runAfterCatch: 18, long: 29, drops: 1 }, issues: [], confidence: {} },
      ],
    },
  });

  // ---------------------------------------------------------- records book

  /** The records book: team single-game records worked out from the games above, the rest made up to match. */
  const recordsBook = (/** @type {number | null} */ teamId) => {
    const year = (/** @type {number} */ seasonId) => seasonById(seasonId).year;
    const played = allGames().filter(({ game }) => game.outcome !== null && game.coached);
    /** @returns {RecordEntry} */
    const E = (/** @type {Partial<RecordEntry>} */ extra) => ({ rank: 1, value: 0, year: 2026, lastYear: null, school: maryland, player: null, game: null, note: null, ...extra });
    /** @returns {RecordCategory} */
    const C = (/** @type {string} */ key, /** @type {string} */ label, /** @type {RecordEntry[]} */ entries, /** @type {RecordCategory["format"]} */ format = "count", lowerIsBetter = false) => ({ key, label, format, lowerIsBetter, entries });
    /** Best five games by a value, ties sharing a rank. */
    const byGame = (/** @type {(g: ScheduleGame) => number | null} */ value, lower = false) => {
      const list = played
        .map(({ seasonId, game }) => ({ seasonId, game, v: value(game) }))
        .filter((x) => x.v !== null)
        .sort((a, b) => (lower ? /** @type {number} */ (a.v) - /** @type {number} */ (b.v) : /** @type {number} */ (b.v) - /** @type {number} */ (a.v)))
        .slice(0, 5);
      return list.map((x, i) =>
        E({
          rank: list.findIndex((y) => y.v === x.v) + 1 || i + 1,
          value: /** @type {number} */ (x.v),
          year: year(x.seasonId),
          game: { id: x.game.id, weekLabel: label(Number(Object.entries(games[x.seasonId]).find(([, g]) => g.id === x.game.id)?.[0])), opponent: x.game.opponent, location: x.game.location, teamScore: x.game.teamScore, opponentScore: x.game.opponentScore, opponentRank: x.game.opponentRank, outcome: x.game.outcome },
        }),
      );
    };
    const hale = { id: 11, firstName: "Marcus", lastName: "Hale", position: "QB" };
    const brooks = { id: 12, firstName: "Devin", lastName: "Brooks", position: "HB" };
    const price = { id: 13, firstName: "Jalen", lastName: "Price", position: "WR" };
    const reed = { id: 16, firstName: "Isaiah", lastName: "Reed", position: "HB" };
    const game1 = byGame((g) => (g.id === 1 ? 1 : null))[0].game;
    return {
      school: teamId === null ? null : maryland,
      schools: [maryland],
      seasons: 2,
      games: played.length,
      sections: [
        {
          key: "teamGame",
          title: "Team: single game",
          records: [
            C("points", "Most points scored", byGame((g) => g.teamScore)),
            C("margin", "Largest margin of victory", byGame((g) => (g.teamScore !== null && g.opponentScore !== null && g.teamScore > g.opponentScore ? g.teamScore - g.opponentScore : null))),
            C("totalOffense", "Most total offense", [E({ value: 488, game: game1 })]),
            C("takeaways", "Most takeaways", []),
            C("fewestPointsAllowed", "Fewest points allowed", byGame((g) => g.opponentScore, true), "count", true),
          ],
        },
        {
          key: "teamSeason",
          title: "Team: season",
          records: [
            C("wins", "Most wins", [E({ value: 8 }), E({ rank: 2, value: 1, year: 2027 })]),
            C("pointsPerGame", "Most points per game", [E({ value: 29.8 }), E({ rank: 2, value: 33, year: 2027, note: "From 2 games' box scores" })], "decimal"),
            C("turnoverMargin", "Best turnover margin", [E({ value: 6 })], "signed"),
          ],
        },
        {
          key: "coach",
          title: "Coach",
          records: [
            C("winStreak", "Longest winning streak", [E({ value: 3, note: "2026 Week 1 to 2026 Week 3" }), E({ rank: 2, value: 2, note: "2026 Week 9 to 2026 Week 10" })]),
            C("highestRankedWin", "Highest-ranked opponent beaten", byGame((g) => (g.outcome === "win" ? g.opponentRank : null), true), "rank", true),
          ],
        },
        {
          key: "playerGame",
          title: "Players: single game",
          records: [
            C("passingYards", "Passing yards", [E({ value: 312, player: hale, game: game1 })]),
            C("rushingYards", "Rushing yards", [E({ value: 141, player: brooks, game: game1 }), E({ rank: 2, value: 64, player: reed, game: game1 })]),
          ],
        },
        {
          key: "playerSeason",
          title: "Players: season",
          records: [
            C("passingYards", "Passing yards", [E({ value: 3412, player: hale }), E({ rank: 2, value: 574, year: 2027, player: hale, note: "From 2 game lines" })]),
            C("receivingYards", "Receiving yards", [E({ value: 1104, player: price })]),
            C("sacks", "Sacks", [], "decimal"),
          ],
        },
        {
          key: "playerCareer",
          title: "Players: career",
          records: [
            C("passingYards", "Passing yards", [E({ value: 3986, lastYear: 2027, player: hale, note: "2 seasons, partly from game lines" })]),
            C("rushingYards", "Rushing yards", [E({ value: 1288, player: brooks, note: "1 season" }), E({ rank: 2, value: 702, lastYear: 2027, player: reed, note: "2 seasons" })]),
          ],
        },
      ],
    };
  };

  // -------------------------------------------------------------- moments

  /** Games saved since the page opened: their moments come back after a save, so the corner messages show. */
  const savedGames = new Set();
  /** @returns {GameMoment[]} */
  const gameMoments = (/** @type {number} */ gameId) =>
    gameId === 1 && savedGames.has(gameId)
      ? [
          {
            kind: "programRecord",
            key: "programRecord:teamGame:passingYards",
            label: "Most passing yards",
            value: 412,
            format: "count",
            previous: 388,
            tied: false,
            player: null,
            school: maryland,
          },
          {
            kind: "careerHigh",
            key: "careerHigh:rushingYards:3",
            label: "Rushing yards",
            value: 164,
            format: "count",
            previous: 141,
            tied: false,
            player: { id: 3, firstName: "Devin", lastName: "Brooks", position: "HB" },
            school: maryland,
          },
        ]
      : [];

  // -------------------------------------------------------------- commands

  const empty = variant === "empty";
  /** @type {Record<string, (args: any) => unknown>} */
  const reads = {
    get_app_info: () => appInfo,
    get_database_status: () => databaseStatus,
    list_dynasties: () => (empty ? [] : [summary()]),
    list_fbs_teams: () => teams.filter((t) => !t.fcs).map((t) => ({ schoolName: t.schoolName, nickname: t.nickname ?? "", abbreviation: t.abbreviation ?? "", conference: t.conference ?? "" })),
    list_teams: () => teams,
    list_team_aliases: () => aliases,
    list_team_conferences: ({ year }) => teams.map((t) => conferenceIn(t, year)),
    list_seasons: () => seasons,
    get_season_calendar: () => calendar,
    get_schedule: ({ seasonId }) => schedule(seasonId),
    get_season_deletion: ({ seasonId }) => seasonDeletion(seasonId),
    get_career: () => (empty ? null : career()),
    get_dynasty_overview: () => (empty ? null : overview()),
    get_career_dashboard: () => (empty ? null : careerDashboard()),
    get_records_book: ({ teamId }) => (empty ? null : recordsBook(teamId)),
    get_opponents: () => (empty ? null : opponents()),
    get_opponent_report: ({ teamId }) => (empty ? null : opponentReport(teamId)),
    get_roster: ({ seasonId }) => roster(seasonId),
    get_rankings: ({ seasonId }) => rankings(seasonId),
    get_bracket: ({ seasonId }) => bracket(seasonId),
    get_game: ({ gameId }) => gamePage(gameId),
    get_game_moments: ({ gameId }) => gameMoments(gameId),
    read_screenshots: () => recognized(),
    read_schedule_screenshots: () => recognizedSchedule(),
    read_season_screenshots: () => recognizedSeasonTotals(),
    read_roster_screenshots: () => recognizedRoster(),
    read_scouting_screenshots: () => recognizedScouting(),
    list_scouted_rosters: ({ seasonId }) => (empty ? [] : scoutedRosters(seasonId)),
    get_scouted_roster: ({ seasonId, teamId }) => scoutedRoster(seasonId, teamId),
    read_rankings_screenshots: () => recognizedRankings(),
    read_all_american_screenshots: () => recognizedAllAmericans(),
    get_all_americans: ({ seasonId }) => (empty ? { seasonId, team: null, lists: [] } : allAmericans(seasonId)),
    save_roster_import: ({ seasonId }) => roster(seasonId),
    save_team_ratings: ({ seasonId }) => roster(seasonId),
    get_season_totals: ({ seasonId }) => seasonTotals(seasonId),
    get_national_ranks: ({ seasonId }) => nationalRanks(seasonId),
    read_national_rank_screenshots: () => recognizedNationalRanks(),
    get_team_efficiency: ({ seasonId }) => teamEfficiency(seasonId),
    get_team_trends: () => teamTrends(),
    get_situations: ({ seasonId }) => situations(seasonId),
    get_offensive_identity: () => offensiveIdentity(),
    get_player_profiles: ({ seasonId }) => playerProfiles(seasonId),
    check_for_update: () => null,
  };
  // Writes change nothing; they answer with what the page reloads, so forms can be shown after "saving".
  /** @type {Record<string, (args: any) => unknown>} */
  const writes = {
    save_game_score: ({ gameId }) => (savedGames.add(gameId), gamePage(gameId)),
    // The real command asks for a folder first; the mock pretends one was picked.
    export_csv: ({ seasonId, tables }) =>
      /** @type {ExportResult} */ ({
        folder: `C:\\Users\\Cam\\Documents\\Terps ${seasonId === null ? "All seasons" : "2026"} CSV 2026-12-31`,
        files: tables.map((/** @type {string} */ t) => `${t}.csv`),
      }),
    save_box_scores: ({ gameId }) => gamePage(gameId),
    save_player_lines: ({ gameId }) => gamePage(gameId),
    save_schedule: ({ seasonId }) => schedule(seasonId),
    delete_season: ({ seasonId }) => seasonDeletion(seasonId),
    save_season_totals: ({ seasonId }) => seasonTotals(seasonId),
    save_all_american_list: ({ list }) => allAmericans(list.seasonId),
    delete_all_american_list: ({ seasonId }) => allAmericans(seasonId),
    get_player_awards: ({ seasonId }) => (empty ? { seasonId, team: null, awards: [] } : playerAwards(seasonId)),
    save_player_awards: ({ seasonId }) => playerAwards(seasonId),
    save_season_player_totals: ({ seasonId }) => seasonTotals(seasonId),
    save_national_ranks: ({ seasonId }) => nationalRanks(seasonId),
    add_roster_player: ({ seasonId }) => roster(seasonId),
    save_roster_entry: ({ seasonId }) => roster(seasonId),
    rename_player: ({ seasonId }) => roster(seasonId),
    remove_roster_entry: ({ seasonId }) => roster(seasonId),
    save_team_rank: ({ seasonId }) => rankings(seasonId),
    clear_team_rank: ({ seasonId }) => rankings(seasonId),
    set_tracked_polls: ({ seasonId }) => rankings(seasonId),
    save_poll_release: ({ seasonId }) => rankings(seasonId),
    delete_poll_release: ({ seasonId }) => rankings(seasonId),
    save_playoff_seeds: ({ seasonId }) => bracket(seasonId),
    save_playoff_result: ({ seasonId }) => bracket(seasonId),
    clear_playoff_result: ({ seasonId }) => bracket(seasonId),
    clear_playoff: ({ seasonId }) => bracket(seasonId),
    save_imported_poll: ({ seasonId }) => ({ rankings: rankings(seasonId), rankedGameIds: [] }),
    save_imported_bracket: ({ seasonId }) => bracket(seasonId),
    select_dynasty: () => summary(),
    record_screenshot_imports: () => null,
    save_scouted_roster: ({ seasonId, teamId }) => scoutedRoster(seasonId, teamId),
    delete_scouted_roster: () => null,
  };

  /** Every command the page called, and those this file has no answer for (the script reports them). */
  const mock = {
    calls: /** @type {string[]} */ ([]),
    unanswered: /** @type {string[]} */ ([]),
    /** Warnings and errors the app sent to the log (tauri-plugin-log levels: 4 warn, 5 error). */
    logs: /** @type {string[]} */ ([]),
  };
  win.__MOCK = mock;
  win.isTauri = true;
  win.__TAURI_INTERNALS__ = {
    transformCallback: () => 0,
    invoke: async (/** @type {string} */ command, /** @type {any} */ args = {}) => {
      if (command === "plugin:log|log") {
        if (args.level >= 4) mock.logs.push(`${args.level === 5 ? "error" : "warn"}: ${args.message}`);
        return null;
      }
      mock.calls.push(command);
      const handler = reads[command] ?? writes[command];
      if (handler) return structuredClone(handler(args));
      if (!mock.unanswered.includes(command)) mock.unanswered.push(command);
      return null;
    },
  };
})();
