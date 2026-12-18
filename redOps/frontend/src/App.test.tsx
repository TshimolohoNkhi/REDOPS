import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// Pretend to be either the desktop app (Tauri) or a plain browser.
const tauri = vi.hoisted(() => ({ isTauri: vi.fn(), invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => tauri);

import App from "./App";

beforeEach(() => {
  tauri.isTauri.mockReset();
  tauri.invoke.mockReset();
});

describe("browser demo mode", () => {
  beforeEach(() => tauri.isTauri.mockReturnValue(false));

  it("shows sample assessments and never talks to Rust", () => {
    render(<App />);
    expect(screen.getByText("Local app checks")).toBeInTheDocument();
    expect(screen.getByText("Staging baseline")).toBeInTheDocument();
    expect(screen.getByText(/Browser preview · sample data only/)).toBeInTheDocument();
    expect(tauri.invoke).not.toHaveBeenCalled();
  });

  it("filters assessments with the search box", async () => {
    render(<App />);
    await userEvent.type(screen.getByPlaceholderText("Find an assessment"), "staging");
    expect(screen.getByText("Staging baseline")).toBeInTheDocument();
    expect(screen.queryByText("Local app checks")).not.toBeInTheDocument();
  });

  it("creates a temporary assessment without saving it anywhere", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getAllByRole("button", { name: /New assessment/ })[0]);
    await user.type(screen.getByLabelText(/assessment name/i), "Brand new check");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /save|create/i }));

    await waitFor(() => expect(screen.getAllByText("Brand new check").length).toBeGreaterThan(0));
    expect(tauri.invoke).not.toHaveBeenCalled();
  });
});

describe("desktop app mode", () => {
  beforeEach(() => tauri.isTauri.mockReturnValue(true));

  it("loads real assessments from Rust, not the samples", async () => {
    tauri.invoke.mockResolvedValue([
      { id: "a1", name: "From the database", environments: [], status: "draft", authorizationConfirmed: true },
    ]);
    render(<App />);
    expect(await screen.findByText("From the database")).toBeInTheDocument();
    expect(screen.queryByText("Local app checks")).not.toBeInTheDocument();
    expect(tauri.invoke).toHaveBeenCalledWith("list_assessments");
    expect(screen.getByText("Saved in your PostgreSQL database")).toBeInTheDocument();
  });

  it("shows an error when assessments cannot be loaded", async () => {
    tauri.invoke.mockRejectedValue("connection refused");
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load assessments: connection refused");
  });

  it("shows loading first, then the list", async () => {
    let finish!: (value: unknown[]) => void;
    tauri.invoke.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    render(<App />);
    expect(screen.getByText("Loading assessments…")).toBeInTheDocument();
    finish([]);
    await waitFor(() => expect(screen.queryByText("Loading assessments…")).not.toBeInTheDocument());
    expect(screen.getByText("No assessments yet")).toBeInTheDocument();
  });
});
