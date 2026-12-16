import { useEffect, useState } from "react";
import { Link } from "react-router";
import { BookOpen } from "lucide-react";

import { NoDynasty } from "@/components/NoDynasty";
import { PageHeader } from "@/components/PageHeader";
import { TeamBanner } from "@/components/TeamBanner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label, NativeSelect } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { getRecordsBook } from "@/services/records";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { RecordCategory, RecordsBook } from "@/types/records";

import { holderText, rankText, recordValue, whenText } from "./recordFormat";

const CAREER = "career";

/** The records book: the best games, seasons, and careers of the coach's program, or of the whole career. */
export function RecordsPage() {
  const active = useActiveDynasty();
  const dynastyStatus = useDynastyStore((state) => state.status);
  const dynastyId = active?.dynasty.id ?? null;
  const currentTeamId = active?.currentJob?.team.id ?? null;

  /** The program shown: a team id, or "career" for the whole career. Starts at the current job's school. */
  const [scope, setScope] = useState<string | null>(null);
  const [book, setBook] = useState<RecordsBook | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setScope(currentTeamId !== null ? String(currentTeamId) : CAREER);
  }, [dynastyId, currentTeamId]);

  useEffect(() => {
    if (dynastyId === null || scope === null) return;
    let cancelled = false;
    getRecordsBook(dynastyId, scope === CAREER ? null : Number(scope))
      .then((next) => {
        if (cancelled) return;
        setBook(next);
        setError(null);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [dynastyId, scope]);

  if (!active) {
    return (
      <>
        <PageHeader title="Records book" description="Your program's best games, seasons, and careers." />
        {dynastyStatus !== "loading" && (
          <NoDynasty icon={BookOpen} description="Start a dynasty to keep its records book." />
        )}
      </>
    );
  }

  const coach = active.coach;
  const held = book?.sections.reduce((n, s) => n + s.records.filter((r) => r.entries.length > 0).length, 0) ?? 0;

  return (
    <>
      <TeamBanner
        title="Records book"
        context={active.dynasty.name}
        schoolName={book?.school?.schoolName ?? "Whole career"}
        subtitle={[
          coach && `Coach ${coach.firstName} ${coach.lastName}`,
          book && !book.school ? "Every school coached" : "Program records",
        ]
          .filter(Boolean)
          .join(" · ")}
        stats={
          book
            ? [
                { label: "Seasons", value: String(book.seasons) },
                { label: "Games", value: String(book.games) },
                { label: "Records set", value: String(held) },
              ]
            : []
        }
      />

      {book && book.schools.length > 1 && (
        <div className="mb-6 flex max-w-md flex-col gap-1.5">
          <Label htmlFor="records-scope">Program</Label>
          <NativeSelect id="records-scope" value={scope ?? CAREER} onChange={(e) => setScope(e.target.value)}>
            {book.schools.map((school) => (
              <option key={school.id} value={String(school.id)}>
                {school.schoolName}
              </option>
            ))}
            <option value={CAREER}>Whole career (every school)</option>
          </NativeSelect>
        </div>
      )}

      {error && (
        <p role="alert" className="mb-4 text-sm text-muted-foreground">
          {error}
        </p>
      )}

      {book && book.games === 0 && (
        <p className="mb-6 max-w-4xl text-sm text-muted-foreground">
          No games with a final score yet. Records fill in as you enter scores, box scores, player lines, and season
          totals.
        </p>
      )}

      {book && (
        <div className="space-y-10">
          {book.sections.map((section) => (
            <section key={section.key} aria-labelledby={`records-${section.key}`}>
              <h2 id={`records-${section.key}`} className="mb-4 text-lg font-semibold">
                {section.title}
              </h2>
              <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
                {section.records.map((record) => (
                  <RecordCard key={record.key} record={record} sectionTitle={section.title} />
                ))}
              </div>
            </section>
          ))}
          <p className="max-w-4xl text-sm text-muted-foreground">
            Only games you coached with a final score count. Season values come from saved season totals, otherwise
            from the games when every game has the value. Players&rsquo; season values come from their saved season
            totals, otherwise from their game lines; defensive records need season totals.
          </p>
        </div>
      )}
    </>
  );
}

function RecordCard({ record, sectionTitle }: { record: RecordCategory; sectionTitle: string }) {
  const [top, ...rest] = record.entries;
  return (
    <Card className="gap-3 py-5">
      <CardHeader className="px-5">
        <CardTitle className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">
          {record.label}
        </CardTitle>
      </CardHeader>
      <CardContent className="px-5">
        {!top ? (
          <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>
        ) : (
          <table className="w-full text-sm">
            <caption className="sr-only">
              {sectionTitle}: {record.label}
            </caption>
            <thead className="sr-only">
              <tr>
                <th scope="col">Rank</th>
                <th scope="col">Value</th>
                <th scope="col">Holder</th>
              </tr>
            </thead>
            <tbody>
              {[top, ...rest].map((entry, i) => (
                <tr key={i} className={cn("align-top", i > 0 && "border-t")}>
                  <td className={cn("w-10 py-2 pr-2 text-muted-foreground tabular-nums", i === 0 && "text-primary")}>
                    {rankText(entry, record.entries)}
                  </td>
                  <td
                    className={cn(
                      "w-20 py-2 pr-3 font-semibold tabular-nums",
                      i === 0 && "font-brand text-2xl leading-none font-bold text-primary",
                    )}
                  >
                    {recordValue(entry.value, record.format)}
                  </td>
                  <td className="py-2">
                    <div className={cn(i === 0 && "font-medium")}>{holderText(entry)}</div>
                    <div className="text-xs text-muted-foreground">
                      {entry.game ? (
                        <Link to={`/games/${entry.game.id}`} className="hover:underline">
                          {whenText(entry)}
                        </Link>
                      ) : (
                        whenText(entry)
                      )}
                      {entry.player && entry.school && ` · ${entry.school.schoolName}`}
                    </div>
                    {entry.note && <div className="text-xs text-muted-foreground italic">{entry.note}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}
