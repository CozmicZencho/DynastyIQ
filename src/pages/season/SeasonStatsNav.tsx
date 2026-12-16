import { NavLink } from "react-router";

import { cn } from "@/lib/utils";

const links = [
  { label: "Team totals", path: "/season-stats" },
  { label: "National leaders", path: "/season-stats/leaders" },
];

/** Switches between the Season stats tabs: your team's totals and your players' national ranks. */
export function SeasonStatsNav() {
  return (
    <nav aria-label="Season stats" className="mb-6 flex gap-1 border-b">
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
