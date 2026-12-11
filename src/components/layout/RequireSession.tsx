import { Navigate, Outlet, useLocation } from "react-router";

import { useSessionStore } from "@/stores/sessionStore";

/** Sends the user to the home page until they choose how to sign in, then back to where they were going. */
export function RequireSession() {
  const mode = useSessionStore((state) => state.mode);
  const location = useLocation();

  if (mode === null) {
    const from = location.pathname + location.search + location.hash;
    return <Navigate to="/welcome" replace state={{ from }} />;
  }
  return <Outlet />;
}
