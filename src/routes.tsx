import type { RouteObject } from "react-router";

import { AppLayout } from "@/components/layout/AppLayout";
import { AnalyticsPage } from "@/pages/analytics/AnalyticsPage";
import { CareerPage } from "@/pages/career/CareerPage";
import { DashboardPage } from "@/pages/dashboard/DashboardPage";
import { DynastiesPage } from "@/pages/dynasties/DynastiesPage";
import { NewDynastyPage } from "@/pages/dynasties/NewDynastyPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { PlayersPage } from "@/pages/players/PlayersPage";
import { SchedulePage } from "@/pages/schedule/SchedulePage";
import { SettingsPage } from "@/pages/settings/SettingsPage";
import { TeamsPage } from "@/pages/teams/TeamsPage";

export const routes: RouteObject[] = [
  {
    path: "/",
    element: <AppLayout />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: "dynasties", element: <DynastiesPage /> },
      { path: "dynasties/new", element: <NewDynastyPage /> },
      { path: "schedule", element: <SchedulePage /> },
      { path: "career", element: <CareerPage /> },
      { path: "players", element: <PlayersPage /> },
      { path: "teams", element: <TeamsPage /> },
      { path: "analytics", element: <AnalyticsPage /> },
      { path: "settings", element: <SettingsPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
];
