import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AnalyticsPage from "./AnalyticsPage";
import type { Assessment, DiscoveredPort, NetworkDiscoveryRun } from "../types";

const assessment: Assessment = {
  id: "a1",
  name: "Office network",
  environments: [],
  status: "draft",
  authorizationConfirmed: true,
};

const port = (p: number, outcome: DiscoveredPort["outcome"], serviceName?: string): DiscoveredPort => ({
  port: p,
  outcome,
  durationMs: 1,
  service: serviceName ? { name: serviceName, evidence: "seen" } : null,
});

function run(id: string, createdAt: number, hosts: NetworkDiscoveryRun["hosts"], range = "192.168.1.0/24"): NetworkDiscoveryRun {
  return { id, assessmentId: "a1", environment: "development", range, addressesChecked: 254, hosts, createdAt };
}

const renderPage = (runs: NetworkDiscoveryRun[], extra: Partial<Parameters<typeof AnalyticsPage>[0]> = {}) =>
  render(<AnalyticsPage assessments={[assessment]} runs={runs} loading={false} error="" onOpenAssessment={() => {}} {...extra} />);

// Reads the number shown under a summary label such as "Open ports".
function total(label: string): string {
  const totals = screen.getByRole("region", { name: "Latest scan totals" });
  return within(totals).getByText(label).parentElement!.children[1].textContent!;
}

describe("AnalyticsPage", () => {
  it("shows an empty message when there are no scans", () => {
    renderPage([]);
    expect(screen.getByText("No scan data to summarize yet")).toBeInTheDocument();
  });

  it("shows loading instead of results while loading", () => {
    renderPage([], { loading: true });
    expect(screen.getByText(/Loading saved scan results/)).toBeInTheDocument();
    expect(screen.queryByText("No scan data to summarize yet")).not.toBeInTheDocument();
  });

  it("shows the error message", () => {
    renderPage([], { error: "database offline" });
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load scan analytics: database offline");
  });

  it("counts replied devices, open ports and plaintext services", () => {
    renderPage([
      run("r1", 100, [
        { address: "192.168.1.1", responded: true, results: [port(22, "open", "SSH"), port(80, "open", "HTTP"), port(443, "closed")] },
        { address: "192.168.1.2", responded: true, results: [port(23, "open", "Telnet")] },
        { address: "192.168.1.3", responded: false, results: [port(22, "timedOut")] },
      ]),
    ]);
    expect(total("Devices replied")).toBe("2");
    expect(total("Open ports")).toBe("3");
    expect(total("Plaintext to review")).toBe("2"); // HTTP and Telnet, not SSH
    expect(total("Ranges scanned")).toBe("1");
    expect(total("Assessments")).toBe("1");
  });

  it("uses only the newest scan for the same range", () => {
    const old = run("old", 100, [{ address: "192.168.1.1", responded: true, results: [port(22, "open", "SSH")] }]);
    const newer = run("new", 200, [{ address: "192.168.1.1", responded: false, results: [] }]);
    renderPage([old, newer]);
    expect(total("Ranges scanned")).toBe("1");
    expect(total("Devices replied")).toBe("0");
    expect(total("Open ports")).toBe("0");
  });

  it("counts different ranges separately", () => {
    renderPage([
      run("a", 100, [{ address: "10.0.0.1", responded: true, results: [port(22, "open")] }], "10.0.0.0/24"),
      run("b", 100, [{ address: "10.0.1.1", responded: true, results: [port(22, "open")] }], "10.0.1.0/24"),
    ]);
    expect(total("Ranges scanned")).toBe("2");
    expect(total("Open ports")).toBe("2");
  });

  it("labels a port-number guess as 'Likely'", () => {
    renderPage([run("r1", 100, [{ address: "192.168.1.1", responded: true, results: [port(445, "open")] }])]);
    expect(screen.getAllByText("Likely SMB").length).toBeGreaterThan(0);
  });

  it("opens the assessment when a result row is clicked", async () => {
    const onOpen = vi.fn();
    renderPage([run("r1", 100, [])], { onOpenAssessment: onOpen });
    await userEvent.click(screen.getByRole("button", { name: /192\.168\.1\.0\/24/ }));
    expect(onOpen).toHaveBeenCalledWith(assessment);
  });
});
