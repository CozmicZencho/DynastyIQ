import { useEffect, useMemo, useState } from "react";
import { NavLink } from "react-router";
import { FileText, Printer } from "lucide-react";

import { NoDynasty } from "@/components/NoDynasty";
import { PageHeader } from "@/components/PageHeader";
import { SeasonPicker } from "@/components/SeasonPicker";
import { Button } from "@/components/ui/button";
import { useSeasons } from "@/hooks/useSeasons";
import { cn } from "@/lib/utils";
import { getAllAmericans, getPlayerAwards } from "@/services/awards";
import { getCareerDashboard } from "@/services/career";
import { getBracket, getRankings } from "@/services/rankings";
import { getSchedule } from "@/services/schedule";
import { getSeasonTotals } from "@/services/seasonStats";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";

import { CsvExport } from "./CsvExport";
import { CareerReport, type CareerReportData } from "./CareerReport";
import { SeasonReport, type SeasonReportData } from "./SeasonReport";

export type ReportKind = "season" | "career" | "export";

const links = [
  { label: "Season report", path: "/reports" },
  { label: "Career report", path: "/reports/career" },
  { label: "CSV export", path: "/reports/export" },
];

/**
 * Printable history reports: one season, or the coach's whole career. Print or save as PDF from the button.
 * The CSV export tab saves the recorded data as spreadsheet files instead.
 */
export function ReportsPage({ kind }: { kind: ReportKind }) {
  const active = useActiveDynasty();
  const status = useDynastyStore((state) => state.status);
  const dynastyId = active?.dynasty.id ?? null;
  const { seasons, seasonId, setSeasonId, error: seasonsError } = useSeasons(dynastyId, active?.seasonCount ?? 0);
  const [season, setSeason] = useState<SeasonReportData | null>(null);
  const [career, setCareer] = useState<CareerReportData | null>(null);
  const [noCoach, setNoCoach] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const generated = useMemo(() => new Date().toLocaleDateString("en-US", { dateStyle: "long" }), []);

  useEffect(() => {
    if (kind !== "season" || dynastyId === null || seasonId === null) return;
    let current = true;
    setSeason(null);
    Promise.all([
      getSchedule(seasonId),
      getRankings(seasonId),
      getBracket(seasonId),
      getAllAmericans(seasonId),
      getPlayerAwards(seasonId),
      getSeasonTotals(seasonId),
      getCareerDashboard(dynastyId),
    ])
      .then(([schedule, rankings, bracket, allAmericans, playerAwards, totals, dashboard]) => {
        if (!current) return;
        const coaching = dashboard?.seasons.find((s) => s.seasonId === seasonId) ?? null;
        setSeason({ schedule, rankings, bracket, allAmericans, playerAwards, totals, coaching });
        setError(null);
      })
      .catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [kind, dynastyId, seasonId]);

  useEffect(() => {
    if (kind !== "career" || dynastyId === null || seasons === null) return;
    let current = true;
    setCareer(null);
    Promise.all([
      getCareerDashboard(dynastyId),
      Promise.all(seasons.map((s) => getAllAmericans(s.id))),
      Promise.all(seasons.map((s) => getPlayerAwards(s.id))),
    ])
      .then(([dashboard, lists, awards]) => {
        if (!current) return;
        setNoCoach(dashboard === null);
        setCareer(
          dashboard
            ? {
                dashboard,
                allAmericans: new Map(lists.map((l) => [l.seasonId, l])),
                playerAwards: new Map(awards.map((a) => [a.seasonId, a])),
              }
            : null,
        );
        setError(null);
      })
      .catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [kind, dynastyId, seasons]);

  const coach = active?.coach;
  const ready = kind === "season" ? season !== null : career !== null;
  const shownError = error ?? seasonsError;

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title="Reports"
          description={
            kind === "export"
              ? "Take your recorded games, box scores, player lines, season totals and roster to a spreadsheet."
              : "A summary of a season or of the coach's whole career, laid out for paper. Print it, or choose Save as PDF in the print window."
          }
          actions={
            active &&
            kind !== "export" && (
              <Button onClick={() => window.print()} disabled={!ready}>
                <Printer />
                Print or save as PDF
              </Button>
            )
          }
        />
        <nav aria-label="Reports" className="mb-6 flex gap-1 border-b">
          {links.map((link) => (
            <NavLink
              key={link.path}
              to={link.path}
              end
              className={({ isActive }) =>
                cn(
                  "-mb-px border-b-2 px-4 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )
              }
            >
              {link.label}
            </NavLink>
          ))}
        </nav>
        {kind === "season" && <SeasonPicker seasons={seasons} seasonId={seasonId} onChange={setSeasonId} />}
      </div>

      {!active && status !== "loading" && (
        <NoDynasty icon={FileText} description="Start a dynasty to make season and career reports." />
      )}
      {shownError && (
        <p role="alert" className="text-sm text-destructive">
          {shownError}
        </p>
      )}

      {active && kind === "export" && <CsvExport dynastyId={active.dynasty.id} seasons={seasons} />}

      {active && kind !== "export" && (
        <div className="mx-auto max-w-6xl rounded-xl border bg-card p-6 shadow-sm sm:p-10 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
          {kind === "season" && season && (
            <SeasonReport
              data={season}
              coachName={coach ? `${coach.firstName} ${coach.lastName}` : null}
              dynastyName={active.dynasty.name}
              generated={generated}
            />
          )}
          {kind === "career" && career && (
            <CareerReport
              data={career}
              dynastyName={active.dynasty.name}
              currentJob={active.currentJob}
              generated={generated}
            />
          )}
          {kind === "career" && noCoach && <p className="text-sm text-muted-foreground">This dynasty has no coach.</p>}
          {!ready && !noCoach && !shownError && <p className="text-sm text-muted-foreground">Loading the report…</p>}
        </div>
      )}
    </>
  );
}
