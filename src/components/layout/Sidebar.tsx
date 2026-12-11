import { NavLink, useNavigate } from "react-router";
import { LogOut, PanelLeftClose, PanelLeftOpen } from "lucide-react";

import { LogoMark, Wordmark } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { footerNavigation, mainNavigation, type NavItem } from "@/navigation";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";

import { DynastySwitcher } from "./DynastySwitcher";

export function Sidebar() {
  const collapsed = useUiStore((state) => state.sidebarCollapsed);
  const toggleSidebar = useUiStore((state) => state.toggleSidebar);
  const signOut = useSessionStore((state) => state.signOut);
  const navigate = useNavigate();

  return (
    <aside
      className={cn(
        "flex shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200",
        collapsed ? "w-16" : "w-60",
      )}
    >
      <div className={cn("flex h-14 items-center gap-2.5 px-4", collapsed && "justify-center px-0")}>
        <LogoMark className="h-6 w-8 shrink-0" />
        {collapsed ? <span className="sr-only">DynastyIQ</span> : <Wordmark className="text-lg" />}
      </div>

      {!collapsed && <DynastySwitcher />}

      <nav aria-label="Main" className="flex flex-1 flex-col gap-1 p-2">
        {mainNavigation.map((item) => (
          <SidebarLink key={item.path} item={item} collapsed={collapsed} />
        ))}
      </nav>

      <div className="flex flex-col gap-1 border-t border-sidebar-border p-2">
        {footerNavigation.map((item) => (
          <SidebarLink key={item.path} item={item} collapsed={collapsed} />
        ))}
        <Button
          variant="ghost"
          size="sm"
          className={footerButton(collapsed)}
          onClick={() => {
            signOut();
            navigate("/welcome", { replace: true });
          }}
          aria-label="Log out"
          title={collapsed ? "Log out" : undefined}
        >
          <LogOut />
          {!collapsed && "Log out"}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className={footerButton(collapsed)}
          onClick={toggleSidebar}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          {!collapsed && "Collapse"}
        </Button>
      </div>
    </aside>
  );
}

function SidebarLink({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  const Icon = item.icon;

  return (
    <NavLink
      to={item.path}
      end={item.path === "/"}
      title={collapsed ? item.label : undefined}
      className={({ isActive }) =>
        cn(
          "flex h-9 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
          isActive && "bg-sidebar-accent text-sidebar-accent-foreground",
          collapsed && "justify-center px-0",
        )
      }
    >
      <Icon className="size-4 shrink-0" />
      {collapsed ? <span className="sr-only">{item.label}</span> : item.label}
    </NavLink>
  );
}

/** Footer buttons line up with the Settings link above them. */
function footerButton(collapsed: boolean) {
  return cn(
    "h-9 justify-start gap-3 px-3 has-[>svg]:px-3",
    collapsed && "justify-center px-0 has-[>svg]:px-0",
  );
}
