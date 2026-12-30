import { NavLink } from "react-router";

import { cn } from "@/lib/utils";

const links = [
  { label: "Team", path: "/analytics" },
  { label: "Players", path: "/analytics/players" },
  { label: "Situations", path: "/analytics/situations" },
  { label: "Roster", path: "/analytics/roster" },
  { label: "Compare", path: "/analytics/compare" },
];

/** Switches between the Analytics pages: team charts, player profiles, situational splits, roster charts, and comparisons. */
export function AnalyticsNav() {
  return (
    <nav aria-label="Analytics" className="mb-6 flex gap-1 border-b">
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
  );
}
