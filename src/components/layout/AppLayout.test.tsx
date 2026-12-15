import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";
import { renderApp } from "@/test/renderApp";

describe("application navigation", () => {
  beforeEach(() => {
    useUiStore.setState({ sidebarCollapsed: false });
  });

  it("opens on the dashboard", () => {
    renderApp();
    expect(screen.getByRole("heading", { level: 1, name: "Dashboard" })).toBeInTheDocument();
  });

  it.each([
    ["Dynasties", "Dynasties"],
    ["Schedule", "Schedule"],
    ["Season stats", "Season stats"],
    ["Career", "Career"],
    ["Roster", "Roster"],
    ["Rankings", "Rankings"],
    ["Teams", "Teams"],
    ["Analytics", "Analytics"],
  ])("navigates to %s", async (link, heading) => {
    const user = userEvent.setup();
    renderApp();
    const nav = screen.getByRole("navigation", { name: "Main" });
    await user.click(within(nav).getByRole("link", { name: link }));
    expect(screen.getByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
  });

  it("marks the current page in the sidebar", () => {
    renderApp("/schedule");
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Schedule" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Dashboard" })).not.toHaveAttribute("aria-current");
  });

  it("collapses and expands the sidebar", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(useUiStore.getState().sidebarCollapsed).toBe(true);
    // Links keep an accessible name while collapsed.
    expect(screen.getByRole("link", { name: "Schedule" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Expand sidebar" }));
    expect(useUiStore.getState().sidebarCollapsed).toBe(false);
  });

  it("logs out to the home page", async () => {
    const user = userEvent.setup();
    const { router } = renderApp("/schedule");
    await user.click(screen.getByRole("button", { name: "Log out" }));
    expect(useSessionStore.getState().mode).toBeNull();
    expect(router.state.location.pathname).toBe("/welcome");
    expect(screen.getByRole("button", { name: "Login Locally" })).toBeInTheDocument();
  });

  it("shows a not-found page for unknown paths", () => {
    renderApp("/no-such-page");
    expect(screen.getByRole("heading", { level: 1, name: "Page not found" })).toBeInTheDocument();
  });
});
