import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { listDynasties } from "@/services/dynasties";
import { useDynastyStore } from "@/stores/dynastyStore";
import { useUiStore } from "@/stores/uiStore";
import { summary, team } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";

vi.mock("@/services/app", () => ({ getAppInfo: vi.fn().mockRejectedValue(new Error("No backend in tests.")) }));
vi.mock("@/services/database", () => ({
  getDatabaseStatus: vi.fn().mockRejectedValue(new Error("No database in tests.")),
}));
vi.mock("@/services/dynasties", () => ({
  listFbsTeams: vi.fn(),
  listDynasties: vi.fn(),
  startDynasty: vi.fn(),
  selectDynasty: vi.fn(),
  updateDynasty: vi.fn(),
  deleteDynasty: vi.fn(),
}));

const root = document.documentElement.style;

function atSchool(schoolName: string) {
  return { ...summary, currentJob: { ...summary.currentJob!, team: team(9, schoolName, "SEC") } };
}

describe("team colors", () => {
  beforeEach(() => {
    useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
    useUiStore.setState({ useTeamColors: true, teamColorOverrides: {} });
    vi.mocked(listDynasties).mockResolvedValue([atSchool("Auburn")]);
  });

  it("theme the app in the coach's school colors", async () => {
    renderApp("/");
    await waitFor(() => expect(root.getPropertyValue("--primary")).toBe("#e87722"));
    expect(root.getPropertyValue("--sidebar")).toBe("#0c2340");
  });

  it("can be turned off in Settings", async () => {
    const user = userEvent.setup();
    renderApp("/settings");
    await waitFor(() => expect(root.getPropertyValue("--primary")).toBe("#e87722"));

    await user.click(screen.getByRole("checkbox", { name: "Use my school's colors" }));

    expect(root.getPropertyValue("--primary")).toBe("");
    expect(screen.queryByLabelText("Auburn primary color")).not.toBeInTheDocument();
  });

  it("can be overridden for the school, and reset", async () => {
    const user = userEvent.setup();
    renderApp("/settings");

    const primary = await screen.findByLabelText("Auburn primary color");
    expect(primary).toHaveValue("#0c2340");
    fireEvent.input(primary, { target: { value: "#1f6f3f" } });

    expect(useUiStore.getState().teamColorOverrides).toEqual({
      Auburn: { primary: "#1f6f3f", secondary: "#e87722" },
    });

    await user.click(screen.getByRole("button", { name: "Reset to Auburn's colors" }));
    expect(useUiStore.getState().teamColorOverrides).toEqual({});
    expect(screen.getByLabelText("Auburn primary color")).toHaveValue("#0c2340");
  });

  it("keeps the gold for a school without colors until the user picks some", async () => {
    vi.mocked(listDynasties).mockResolvedValue([atSchool("Montana State")]);
    renderApp("/settings");

    expect(await screen.findByText("DynastyIQ has no colors for Montana State. Pick them below to use them."))
      .toBeInTheDocument();
    expect(root.getPropertyValue("--primary")).toBe("");

    fireEvent.input(screen.getByLabelText("Montana State primary color"), { target: { value: "#00205b" } });
    await waitFor(() => expect(root.getPropertyValue("--primary")).not.toBe(""));
  });

  it("explain when the coach has no job", async () => {
    vi.mocked(listDynasties).mockResolvedValue([{ ...summary, currentJob: null }]);
    renderApp("/settings");
    expect(await screen.findByText(/no current job in this dynasty/)).toBeInTheDocument();
  });
});
