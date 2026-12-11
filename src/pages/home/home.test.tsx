import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import { useDynastyStore } from "@/stores/dynastyStore";
import { useSessionStore } from "@/stores/sessionStore";
import { renderApp } from "@/test/renderApp";

describe("home page", () => {
  beforeEach(() => {
    useSessionStore.setState({ mode: null });
    useDynastyStore.setState({ activeId: null, dynasties: [], status: "idle", error: null });
  });

  it("shows first, before the dashboard", () => {
    renderApp("/");
    expect(screen.getByRole("heading", { level: 1, name: "DynastyIQ" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Main" })).not.toBeInTheDocument();
  });

  it("keeps online login turned off for now", () => {
    renderApp("/");
    const online = screen.getByRole("button", { name: "Login Online" });
    expect(online).toBeDisabled();
    expect(online).toHaveAccessibleDescription(/coming in a later version/);
  });

  it("opens the dashboard after logging in locally", async () => {
    const user = userEvent.setup();
    const { router } = renderApp("/");
    await user.click(screen.getByRole("button", { name: "Login Locally" }));
    expect(useSessionStore.getState().mode).toBe("local");
    expect(router.state.location.pathname).toBe("/");
    expect(screen.getByRole("heading", { level: 1, name: "Dashboard" })).toBeInTheDocument();
  });

  it("goes on to the page that was asked for", async () => {
    const user = userEvent.setup();
    const { router } = renderApp("/schedule");
    await user.click(screen.getByRole("button", { name: "Login Locally" }));
    expect(router.state.location.pathname).toBe("/schedule");
  });

  it("skips itself once logged in", () => {
    useSessionStore.setState({ mode: "local" });
    const { router } = renderApp("/welcome");
    expect(router.state.location.pathname).toBe("/");
  });
});
