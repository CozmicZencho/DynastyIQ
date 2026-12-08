import { useEffect } from "react";
import { Outlet } from "react-router";

import { useDynastyStore } from "@/stores/dynastyStore";

import { Sidebar } from "./Sidebar";

export function AppLayout() {
  useEffect(() => {
    const { status, load } = useDynastyStore.getState();
    if (status === "idle") void load();
  }, []);

  return (
    <div className="flex h-full">
      <Sidebar />
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-8 py-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
