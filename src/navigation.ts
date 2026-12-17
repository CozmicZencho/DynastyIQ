import {
  Award,
  BarChart3,
  BookOpen,
  Briefcase,
  CalendarDays,
  FileText,
  History,
  LayoutDashboard,
  ListOrdered,
  Settings,
  Shield,
  Sigma,
  Swords,
  Telescope,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  path: string;
  icon: LucideIcon;
}

/** Main navigation, in sidebar order. Routes are defined in `routes.tsx`. */
export const mainNavigation: NavItem[] = [
  { label: "Dashboard", path: "/", icon: LayoutDashboard },
  { label: "Dynasties", path: "/dynasties", icon: Trophy },
  { label: "Schedule", path: "/schedule", icon: CalendarDays },
  { label: "Season stats", path: "/season-stats", icon: Sigma },
  { label: "Career", path: "/career", icon: Briefcase },
  { label: "Timeline", path: "/timeline", icon: History },
  { label: "Roster", path: "/roster", icon: Users },
  { label: "Scouting", path: "/scouting", icon: Telescope },
  { label: "Opponents", path: "/opponents", icon: Swords },
  { label: "Rankings", path: "/rankings", icon: ListOrdered },
  { label: "Awards", path: "/awards", icon: Award },
  { label: "Records", path: "/records", icon: BookOpen },
  { label: "Teams", path: "/teams", icon: Shield },
  { label: "Analytics", path: "/analytics", icon: BarChart3 },
  { label: "Reports", path: "/reports", icon: FileText },
];

export const footerNavigation: NavItem[] = [
  { label: "Settings", path: "/settings", icon: Settings },
];
