import {
  BarChart3,
  Briefcase,
  CalendarDays,
  LayoutDashboard,
  Settings,
  Shield,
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
  { label: "Career", path: "/career", icon: Briefcase },
  { label: "Players", path: "/players", icon: Users },
  { label: "Teams", path: "/teams", icon: Shield },
  { label: "Analytics", path: "/analytics", icon: BarChart3 },
];

export const footerNavigation: NavItem[] = [
  { label: "Settings", path: "/settings", icon: Settings },
];
