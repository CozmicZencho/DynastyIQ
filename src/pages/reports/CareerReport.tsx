import { listLabel } from "@/lib/allAmericans";
import { awardName, winnerName } from "@/lib/playerAwards";
import { coachRoleAbbreviation, coachRoleLabel } from "@/lib/format";
import { recordText, winPercentage } from "@/pages/career/CareerDashboard";
import type { SeasonAllAmericans, SeasonPlayerAwards } from "@/types/awards";
import type { CareerDashboard, CareerSplits, PostseasonGame } from "@/types/career";
import type { CurrentJob } from "@/types/dynasty";
import type { GamePhase } from "@/types/schedule";

import { allAmericanHonors, finalRankText } from "./reportData";
import { Empty, Facts, ReportHeader, ReportTable, Section } from "./ReportParts";

export interface CareerReportData {
  dashboard: CareerDashboard;
  /** Each season's All-American lists, by season id. */
  allAmericans: Map<number, SeasonAllAmericans>;
  /** Each season's individual awards, by season id. */
  playerAwards: Map<number, SeasonPlayerAwards>;
}

type SplitKey = Exclude<keyof CareerSplits, "ranksRecorded">;

const SPLITS: { key: SplitKey; label: string }[] = [
  { key: "overall", label: "Overall" },
  { key: "conference", label: "Conference games" },
  { key: "regularSeason", label: "Regular season" },
  { key: "conferenceChampionship", label: "Conference championships" },
  { key: "bowl", label: "Bowl games" },
  { key: "playoff", label: "Playoff games" },
  { key: "vsRanked", label: "Against ranked teams" },
  { key: "vsTop10", label: "Against the top 10" },
  { key: "home", label: "Home" },
  { key: "away", label: "Away" },
  { key: "neutral", label: "Neutral site" },
];

const PHASES: Partial<Record<GamePhase, string>> = {
  conference_championship: "Conference championship",
  bowl: "Bowl",
  playoff: "Playoff",
};

/** A whole coaching career on paper: record, stops, seasons, the postseason, individual awards, and All-Americans. */
export function CareerReport({
  data,
  dynastyName,
  currentJob,
  generated,
}: {
  data: CareerReportData;
  dynastyName: string;
  currentJob: CurrentJob | null;
  generated: string;
}) {
  const { dashboard, allAmericans, playerAwards } = data;
  const { coach, splits, bySchool, seasons, postseason } = dashboard;
  const conferenceTitles = seasons.filter((s) => s.conferenceTitle).length;
  const nationalTitles = seasons.filter((s) => s.nationalTitle).length;
  const ranked = (key: SplitKey) => splits.ranksRecorded || (key !== "vsRanked" && key !== "vsTop10");
  const nationalHonors = seasons.flatMap((s) =>
    (allAmericans.get(s.seasonId)?.lists ?? [])
      .filter((list) => list.scope === "National" && !list.team.startsWith("preseason"))
      .flatMap((list) => list.rows.map((row) => ({ year: s.year, list, row }))),
  );

  const trophies = seasons.flatMap((s) =>
    (playerAwards.get(s.seasonId)?.awards ?? []).map((award) => ({ year: s.year, award })),
  );

  return (
    <article aria-label="Career report" className="space-y-8">
      <ReportHeader
        kicker="Career report"
        title={`Coach ${coach.firstName} ${coach.lastName}`}
        lines={[
          currentJob
            ? `${coachRoleLabel(currentJob.role)} at ${currentJob.team.schoolName} since ${currentJob.sinceYear}`
            : "No current job",
          `${dynastyName} · Made ${generated}`,
        ]}
      />

      <Facts
        label="Career at a glance"
        facts={[
          { label: "Career record", value: recordText(splits.overall), note: winPercentage(splits.overall) },
          { label: "Seasons", value: String(seasons.length) },
          { label: "Bowl record", value: recordText(splits.bowl) },
          { label: "Playoff record", value: recordText(splits.playoff) },
          { label: "Conference titles", value: String(conferenceTitles) },
          { label: "National titles", value: String(nationalTitles) },
        ]}
      />

      <div className="grid gap-8 lg:grid-cols-2 print:grid-cols-2">
        <Section title="Coaching stops">
          {bySchool.length > 0 ? (
            <ReportTable
              caption="Coaching stops"
              head={["School", "Years", "Record", "Pct", "Titles"]}
              numeric={[2, 3]}
              rows={bySchool.map((s) => ({
                key: s.team.id,
                cells: [
                  `${s.team.schoolName} (${s.roles.map(coachRoleAbbreviation).join(", ")})`,
                  s.lastYear === null ? `${s.firstYear}–present` : s.lastYear === s.firstYear ? String(s.firstYear) : `${s.firstYear}–${s.lastYear}`,
                  recordText(s.record),
                  winPercentage(s.record),
                  titlesText(s.conferenceTitles, s.nationalTitles),
                ],
              }))}
            />
          ) : (
            <Empty>No coaching jobs yet.</Empty>
          )}
        </Section>

        <Section title="Records by game">
          <ReportTable
            caption="Records by game"
            head={["Games", "Record", "Pct"]}
            numeric={[1, 2]}
            rows={SPLITS.map(({ key, label }) => ({
              key,
              cells: [
                label,
                ranked(key) ? recordText(splits[key]) : "—",
                ranked(key) ? winPercentage(splits[key]) : "—",
              ],
            }))}
          />
          {!splits.ranksRecorded && (
            <p className="mt-2 text-xs text-muted-foreground">Ranked records need opponents' ranks at kickoff.</p>
          )}
        </Section>
      </div>

      <Section title="Season by season">
        {seasons.length > 0 ? (
          <ReportTable
            caption="Season by season"
            head={["Season", "Team", "Role", "Record", "Conference", "Final rank", "Titles", "All-Americans"]}
            numeric={[3, 4, 7]}
            rows={seasons.map((s) => {
              const honors = allAmericans.get(s.seasonId);
              return {
                key: s.seasonId,
                cells: [
                  String(s.year),
                  s.team.schoolName,
                  `${coachRoleAbbreviation(s.role)}${s.leftDuringSeason ? " (left during season)" : ""}`,
                  recordText(s.record),
                  recordText(s.conferenceRecord),
                  finalRankText(s) ?? "—",
                  titlesText(s.conferenceTitle ? 1 : 0, s.nationalTitle ? 1 : 0),
                  honors ? String(allAmericanHonors(honors)) : "—",
                ],
              };
            })}
          />
        ) : (
          <Empty>No seasons coached yet.</Empty>
        )}
      </Section>

      <Section title="Postseason">
        {postseason.length > 0 ? (
          <ReportTable
            caption="Postseason"
            head={["Season", "Game", "Team", "Opponent", "Result"]}
            rows={postseason.map((g) => ({
              key: g.gameId,
              cells: [
                String(g.year),
                g.name ?? PHASES[g.phase] ?? "",
                withRank(g.team.schoolName, g.teamRank),
                withRank(g.opponent.fcs ? "FCS opponent" : g.opponent.schoolName, g.opponentRank),
                postseasonResult(g),
              ],
            }))}
          />
        ) : (
          <Empty>No conference championship, bowl, or playoff games yet.</Empty>
        )}
      </Section>

      <Section title="Individual awards">
        {trophies.length > 0 ? (
          <ReportTable
            caption="Individual awards"
            head={["Season", "Award", "Position", "Player"]}
            rows={trophies.map(({ year, award }) => ({
              key: `${year}-${award.award}`,
              cells: [String(year), awardName(award.award), award.position ?? "—", winnerName(award)],
            }))}
          />
        ) : (
          <Empty>No individual awards recorded.</Empty>
        )}
      </Section>

      <Section title="National All-Americans">
        {nationalHonors.length > 0 ? (
          <ReportTable
            caption="National All-Americans"
            head={["Season", "Team", "Position", "Player"]}
            rows={nationalHonors.map(({ year, list, row }) => ({
              key: row.id,
              cells: [String(year), listLabel(list.scope, list.team), row.position, row.name],
            }))}
          />
        ) : (
          <Empty>No National All-Americans recorded.</Empty>
        )}
      </Section>
    </article>
  );
}

function titlesText(conference: number, national: number): string {
  const parts = [
    national > 0 && (national > 1 ? `${national} national` : "National"),
    conference > 0 && (conference > 1 ? `${conference} conference` : "Conference"),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : "—";
}

function withRank(name: string, rank: number | null): string {
  return rank ? `#${rank} ${name}` : name;
}

function postseasonResult(game: PostseasonGame): string {
  if (!game.outcome || game.teamScore === null || game.opponentScore === null) return "Not played";
  return `${game.outcome === "win" ? "W" : "L"} ${game.teamScore}–${game.opponentScore}`;
}
