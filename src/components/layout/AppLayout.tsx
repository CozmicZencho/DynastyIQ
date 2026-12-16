import { useEffect } from "react";
import { Outlet } from "react-router";

import { useTeamTheme } from "@/hooks/useTeamTheme";
import { useDynastyStore } from "@/stores/dynastyStore";

import { Sidebar } from "./Sidebar";
import { UpdateBanner } from "./UpdateBanner";

export function AppLayout() {
  useTeamTheme();

  useEffect(() => {
    const { status, load } = useDynastyStore.getState();
    if (status === "idle") void load();
  }, []);

  return (
    <div className="flex h-full">
      <Sidebar />
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-8 py-8">
          <UpdateBanner />
          <Outlet />
        </div>
      </main>
    </div>
  );
}
