import { useEffect } from "react";
import { Outlet } from "react-router";

import { CornerMessages } from "@/components/CornerMessages";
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
    <div className="flex h-full print:block print:h-auto">
      <div className="contents print:hidden">
        <Sidebar />
      </div>
      {/* `relative` keeps absolutely positioned children (such as sr-only table
          captions) inside this scroll area. Without it they stretch the window,
          which then gets a second scroll bar. */}
      <main className="relative flex-1 overflow-y-auto print:overflow-visible">
        {/* Pages grow with the window up to 1760px, so wide screens aren't mostly margin.
            Pages that are mostly text or forms wrap themselves in `ReadingWidth`. */}
        <div className="mx-auto max-w-[1760px] px-6 py-8 xl:px-10 print:max-w-none print:p-0">
          <div className="print:hidden">
            <UpdateBanner />
          </div>
          <Outlet />
        </div>
      </main>
      <CornerMessages />
    </div>
  );
}
