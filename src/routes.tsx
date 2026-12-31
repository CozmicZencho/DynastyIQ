import type { RouteObject } from "react-router";

import { AppLayout } from "@/components/layout/AppLayout";
import { RequireSession } from "@/components/layout/RequireSession";
import { AnalyticsPage } from "@/pages/analytics/AnalyticsPage";
import { PlayerAnalyticsPage } from "@/pages/analytics/PlayerAnalyticsPage";
import { SituationsPage } from "@/pages/analytics/SituationsPage";
import { RosterAnalyticsPage } from "@/pages/analytics/RosterAnalyticsPage";
import { ComparePage } from "@/pages/analytics/ComparePage";
import { AwardsPage } from "@/pages/awards/AwardsPage";
import { CareerPage } from "@/pages/career/CareerPage";
import { DashboardPage } from "@/pages/dashboard/DashboardPage";
import { GamePage } from "@/pages/games/GamePage";
import { HomePage } from "@/pages/home/HomePage";
import { DynastiesPage } from "@/pages/dynasties/DynastiesPage";
import { NewDynastyPage } from "@/pages/dynasties/NewDynastyPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { OpponentPage } from "@/pages/opponents/OpponentPage";
import { OpponentsPage } from "@/pages/opponents/OpponentsPage";
import { RankingsPage } from "@/pages/rankings/RankingsPage";
import { RecordsPage } from "@/pages/records/RecordsPage";
import { ReportsPage } from "@/pages/reports/ReportsPage";
import { RosterPage } from "@/pages/roster/RosterPage";
import { SchedulePage } from "@/pages/schedule/SchedulePage";
import { ScoutingPage } from "@/pages/scouting/ScoutingPage";
import { NationalLeadersPage } from "@/pages/season/NationalLeadersPage";
import { SeasonStatsPage } from "@/pages/season/SeasonStatsPage";
import { SettingsPage } from "@/pages/settings/SettingsPage";
import { TeamsPage } from "@/pages/teams/TeamsPage";
import { TimelinePage } from "@/pages/timeline/TimelinePage";

export const routes: RouteObject[] = [
  { path: "/welcome", element: <HomePage /> },
  {
    element: <RequireSession />,
    children: [
      {
        path: "/",
        element: <AppLayout />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: "dynasties", element: <DynastiesPage /> },
          { path: "dynasties/new", element: <NewDynastyPage /> },
          { path: "schedule", element: <SchedulePage /> },
          { path: "season-stats", element: <SeasonStatsPage /> },
          { path: "season-stats/leaders", element: <NationalLeadersPage /> },
          { path: "games/:gameId", element: <GamePage /> },
          { path: "career", element: <CareerPage /> },
          { path: "timeline", element: <TimelinePage /> },
          { path: "roster", element: <RosterPage /> },
          { path: "scouting", element: <ScoutingPage /> },
          { path: "opponents", element: <OpponentsPage /> },
          { path: "opponents/:teamId", element: <OpponentPage /> },
          { path: "rankings", element: <RankingsPage /> },
          { path: "awards", element: <AwardsPage /> },
          { path: "records", element: <RecordsPage /> },
          { path: "teams", element: <TeamsPage /> },
          { path: "analytics", element: <AnalyticsPage /> },
          { path: "analytics/players", element: <PlayerAnalyticsPage /> },
          { path: "analytics/situations", element: <SituationsPage /> },
          { path: "analytics/roster", element: <RosterAnalyticsPage /> },
          { path: "analytics/compare", element: <ComparePage /> },
          { path: "reports", element: <ReportsPage kind="season" /> },
          { path: "reports/career", element: <ReportsPage kind="career" /> },
          { path: "reports/export", element: <ReportsPage kind="export" /> },
          { path: "settings", element: <SettingsPage /> },
          { path: "*", element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
