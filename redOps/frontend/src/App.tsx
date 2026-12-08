import { useEffect, useMemo, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  ArrowUpRight,
  BarChart3,
  ChevronRight,
  CircleHelp,
  Command,
  FolderKanban,
  Gauge,
  Plus,
  Search,
  ShieldCheck,
  TerminalSquare,
} from "lucide-react";
import AssessmentDetails from "./components/AssessmentDetails";
import AnalyticsPage from "./components/AnalyticsPage";
import AssessmentForm from "./components/AssessmentForm";
import type { Assessment, CreateAssessmentRequest, NetworkDiscoveryRun } from "./types";
import { environmentLabel, targetLabel, triggerLabel } from "./types";

// These sample rows appear only when the interface is opened in a browser.
const browserExamples: Assessment[] = [
  {
    id: "RA-example-local",
    name: "Local app checks",
    environments: [{
      kind: "development",
      targets: [{ kind: "localService", address: "localhost", port: 3000 }],
      trigger: "onChange",
      profile: "focused",
    }],
    status: "draft",
    authorizationConfirmed: true,
  },
  {
    id: "RA-example-stage",
    name: "Staging baseline",
    environments: [{
      kind: "staging",
      targets: [{ kind: "host", address: "staging.example.com", port: 443 }],
      trigger: "manual",
      profile: "full",
    }],
    status: "planned",
    authorizationConfirmed: true,
  },
];

function StatusTag({ status }: { status: Assessment["status"] }) {
  const styles = {
    draft: "border-white/10 bg-white/[0.04] text-zinc-400",
    planned: "border-red-500/20 bg-red-500/[0.08] text-red-300",
    completed: "border-emerald-500/20 bg-emerald-500/[0.07] text-emerald-300",
  };
  return <span className={`rounded-full border px-2.5 py-1 text-[9px] font-medium uppercase tracking-[.12em] ${styles[status]}`}>{status}</span>;
}

export default function App() {
  const [assessments, setAssessments] = useState<Assessment[]>(browserExamples);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [selected, setSelected] = useState<Assessment | null>(null);
  const [page, setPage] = useState<"overview" | "assessments" | "analytics">("overview");
  const [assessmentNavClicks, setAssessmentNavClicks] = useState(0);
  const [networkRuns, setNetworkRuns] = useState<NetworkDiscoveryRun[]>([]);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState("");
  const [analyticsRefresh, setAnalyticsRefresh] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // The desktop app reads real records from Rust; a browser keeps the sample rows.
  useEffect(() => {
    if (!isTauri()) return;
    setLoading(true);
    invoke<Assessment[]>("list_assessments")
      .then(setAssessments)
      .catch((cause) => setError(`Could not load assessments: ${String(cause)}`))
      .finally(() => setLoading(false));
  }, []);

  // Load scan history for the analytics page from the assessments saved in PostgreSQL.
  useEffect(() => {
    if (!isTauri() || page !== "analytics") return;
    let cancelled = false;
    setAnalyticsLoading(true);
    setAnalyticsError("");
    Promise.all(assessments.map((assessment) =>
      invoke<NetworkDiscoveryRun[]>("list_network_discovery_runs", { assessmentId: assessment.id }),
    ))
      .then((histories) => {
        if (!cancelled) setNetworkRuns(histories.flat());
      })
      .catch((cause) => {
        if (!cancelled) setAnalyticsError(String(cause));
      })
      .finally(() => {
        if (!cancelled) setAnalyticsLoading(false);
      });
    return () => { cancelled = true; };
  }, [assessments, page, analyticsRefresh]);

  // Bring the assessment list into view after choosing it from the sidebar.
  useEffect(() => {
    if (page === "assessments") {
      document.getElementById("assessment-list")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [page, assessmentNavClicks]);

  const visibleAssessments = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return assessments;
    return assessments.filter((assessment) => {
      const details = assessment.environments.flatMap((environment) =>
        environment.targets.map(targetLabel),
      ).join(" ");
      return `${assessment.name} ${details}`.toLowerCase().includes(term);
    });
  }, [assessments, search]);

  // Save through Rust on desktop. Browser previews use temporary sample state.
  async function createAssessment(request: CreateAssessmentRequest) {
    let assessment: Assessment;
    if (isTauri()) {
      assessment = await invoke<Assessment>("create_assessment", { request });
    } else {
      assessment = { ...request, id: `RA-preview-${Date.now()}`, status: "draft" };
    }
    setAssessments((current) => [assessment, ...current]);
    setShowForm(false);
    setSelected(assessment);
  }

  return (
    <div className="app-shell min-h-screen bg-[#09090a] text-zinc-100 selection:bg-red-500/30">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[238px] flex-col border-r border-white/[0.07] bg-[#0c0c0e] md:flex">
        <div className="flex h-[76px] items-center gap-3 border-b border-white/[0.07] px-5">
          <div className="grid h-9 w-9 place-items-center rounded-[11px] bg-red-600 text-[17px] font-black text-white shadow-[0_0_22px_rgba(220,38,38,.24)]">R</div>
          <div><p className="text-[15px] font-bold tracking-tight text-white">red<span className="text-red-500">Ops</span></p><p className="mt-0.5 text-[8px] uppercase tracking-[.22em] text-zinc-600">Security workspace</p></div>
        </div>

        <div className="px-3 pt-6">
          <p className="mb-2 px-2 text-[8px] font-semibold uppercase tracking-[.18em] text-zinc-600">Workspace</p>
          <nav aria-label="Main navigation" className="space-y-1">
            <button onClick={() => setPage("overview")} aria-current={page === "overview" ? "page" : undefined} className={`group relative flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[10px] transition ${page === "overview" ? "bg-red-500/[0.09] font-medium text-red-200" : "text-zinc-500 hover:bg-white/[0.035] hover:text-zinc-300"}`}>
              {page === "overview" && <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-red-500" />}
              <span className={`grid h-6 w-6 place-items-center rounded-md ${page === "overview" ? "bg-red-500/10 text-red-300" : "text-zinc-600 group-hover:text-zinc-300"}`}><Gauge size={13} /></span>
              <span>Overview</span>
            </button>
            <button onClick={() => { setPage("assessments"); setAssessmentNavClicks((count) => count + 1); }} aria-current={page === "assessments" ? "page" : undefined} className={`group relative flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[10px] transition ${page === "assessments" ? "bg-red-500/[0.09] font-medium text-red-200" : "text-zinc-500 hover:bg-white/[0.035] hover:text-zinc-300"}`}>
              {page === "assessments" && <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-red-500" />}
              <span className={`grid h-6 w-6 place-items-center rounded-md ${page === "assessments" ? "bg-red-500/10 text-red-300" : "text-zinc-600 group-hover:text-zinc-300"}`}><FolderKanban size={13} /></span>
              <span>Assessments</span><span className={`ml-auto rounded-md px-1.5 py-0.5 text-[8px] tabular-nums ${page === "assessments" ? "bg-red-500/10 text-red-200/70" : "bg-white/[0.045] text-zinc-600"}`}>{assessments.length}</span>
            </button>
            <button onClick={() => setPage("analytics")} aria-current={page === "analytics" ? "page" : undefined} className={`group relative flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[10px] transition ${page === "analytics" ? "bg-red-500/[0.09] font-medium text-red-200" : "text-zinc-500 hover:bg-white/[0.035] hover:text-zinc-300"}`}>
              {page === "analytics" && <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-red-500" />}
              <span className={`grid h-6 w-6 place-items-center rounded-md ${page === "analytics" ? "bg-red-500/10 text-red-300" : "text-zinc-600 group-hover:text-zinc-300"}`}><BarChart3 size={13} /></span>
              <span>Analytics</span>
            </button>
          </nav>
        </div>

        <div className="mx-5 my-5 border-t border-white/[0.06]" />
        <div className="px-4">
          <p className="mb-3 px-2 text-[8px] font-semibold uppercase tracking-[.18em] text-zinc-600">Build path</p>
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.015] p-3">
            <div className="flex gap-2.5">
              <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-red-500/15 text-[8px] font-semibold text-red-300">1</span>
              <div><p className="text-[9px] font-medium text-zinc-300">Set scope</p><p className="mt-0.5 text-[8px] text-zinc-600">In progress</p></div>
            </div>
            <div className="ml-[7px] h-3 border-l border-white/[0.08]" />
            <div className="flex gap-2.5">
              <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border border-white/10 text-[8px] text-zinc-600">2</span>
              <div><p className="text-[9px] text-zinc-500">Check services</p><p className="mt-0.5 text-[8px] text-zinc-700">Next</p></div>
            </div>
            <div className="ml-[7px] h-3 border-l border-white/[0.08]" />
            <div className="flex gap-2.5">
              <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border border-white/10 text-[8px] text-zinc-600">3</span>
              <div><p className="text-[9px] text-zinc-500">Review findings</p><p className="mt-0.5 text-[8px] text-zinc-700">Planned</p></div>
            </div>
          </div>
        </div>

        <div className="mt-auto p-4">
          <div className="rounded-xl border border-white/[0.07] bg-[#111113] p-3.5">
            <div className="mb-2 flex items-center gap-2 text-[9px] font-medium text-zinc-300"><TerminalSquare size={12} className="text-red-400" /> Current checks</div>
            <p className="text-[8px] leading-relaxed text-zinc-600">One port, one host, or a small private range; flags possible plaintext services.</p>
          </div>
          <button className="mt-3 flex items-center gap-2 px-2 text-[10px] text-zinc-700 hover:text-zinc-400"><CircleHelp size={13} /> Help</button>
        </div>
      </aside>

      <div className="md:pl-[238px]">
        <header className="sticky top-0 z-20 flex h-[76px] items-center justify-between border-b border-white/[0.06] bg-[#09090a]/90 px-5 backdrop-blur-xl sm:px-8">
          <div className="flex items-center gap-2 text-[10px] text-zinc-600"><span>redOps</span><ChevronRight size={12} /><span className="text-zinc-300">{page === "analytics" ? "Analytics" : page === "assessments" ? "Assessments" : "Overview"}</span></div>
          <div className="flex items-center gap-3">
            <div className={`hidden items-center gap-2 rounded-full border px-2.5 py-1.5 sm:flex ${isTauri() ? "border-emerald-500/15 bg-emerald-500/[0.04]" : "border-amber-500/15 bg-amber-500/[0.04]"}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${isTauri() ? "bg-emerald-400" : "bg-amber-400"}`} />
              <span className={`text-[8px] uppercase tracking-[.14em] ${isTauri() ? "text-emerald-300/80" : "text-amber-300/80"}`}>{isTauri() ? "Desktop · PostgreSQL" : "Browser preview"}</span>
            </div>
            <div className="grid h-8 w-8 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-[9px] font-semibold text-zinc-400">RO</div>
          </div>
        </header>

        <main className="mx-auto max-w-[1360px] px-5 pb-12 pt-8 sm:px-8 sm:pt-10">
          {page === "analytics" ? <AnalyticsPage
            assessments={assessments}
            runs={networkRuns}
            loading={analyticsLoading}
            error={analyticsError}
            onOpenAssessment={setSelected}
          /> : <>
          <section className="mb-8 flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
            <div>
              <p className="mb-3 flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[.2em] text-red-400"><span className="h-px w-6 bg-red-500" /> Assessment management <span className="text-zinc-700">/ 01</span></p>
              <h1 className="max-w-[680px] text-[30px] font-semibold leading-[1.08] tracking-[-.045em] text-white sm:text-[42px]">Test what you build.<br /><span className="text-zinc-600">Keep every result in context.</span></h1>
              <p className="mt-4 max-w-[540px] text-[12px] leading-relaxed text-zinc-500">Create one workspace for your local development checks and your later staging review.</p>
            </div>
            <button onClick={() => setShowForm(true)} className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-red-600 px-4 text-[11px] font-semibold text-white shadow-lg shadow-red-950/30 transition hover:bg-red-500"><Plus size={14} /> New assessment</button>
          </section>

          <section className="mb-8 grid gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(260px,.72fr)]">
            <div className="relative overflow-hidden rounded-2xl border border-red-500/15 bg-[linear-gradient(112deg,rgba(94,18,23,.32),rgba(23,16,18,.55)_48%,rgba(16,16,18,.9))] p-5 sm:p-6">
              <div className="pointer-events-none absolute -right-14 -top-24 h-64 w-64 rounded-full border border-red-500/[0.07]" /><div className="pointer-events-none absolute -right-5 -top-16 h-48 w-48 rounded-full border border-red-500/[0.06]" />
              <div className="relative flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
                <div className="max-w-[440px]"><p className="mb-3 text-[9px] font-semibold uppercase tracking-[.18em] text-red-300/75">Your assessment workspace</p><h2 className="text-[18px] font-semibold tracking-tight text-zinc-100">Plan first. Check with intent.</h2><p className="mt-2 text-[11px] leading-relaxed text-zinc-400/80">Development and Staging can use different targets and start times. Each check is saved back to its assessment.</p></div>
                <div className="flex shrink-0 items-center gap-3 text-[9px] uppercase tracking-[.13em]"><span className="rounded-md border border-white/10 bg-black/20 px-2.5 py-2 text-zinc-400">Development</span><ArrowUpRight size={13} className="text-red-400" /><span className="rounded-md border border-white/10 bg-black/20 px-2.5 py-2 text-zinc-400">Staging</span></div>
              </div>
            </div>
            <div className="flex flex-col justify-between rounded-2xl border border-white/[0.07] bg-[#0e0e10] p-5 sm:p-6">
              <div><p className="text-[9px] font-semibold uppercase tracking-[.18em] text-zinc-600">What works now</p><p className="mt-3 text-[13px] font-medium text-zinc-200">Check a port, a host, or a small network range.</p><p className="mt-2 text-[10px] leading-relaxed text-zinc-600">Saved results can be reviewed in Analytics.</p></div>
              <div className="mt-5 flex items-center justify-between border-t border-white/[0.06] pt-3 text-[9px] text-zinc-600"><span>PostgreSQL storage</span><span className="flex items-center gap-1.5 text-emerald-700"><span className="h-1 w-1 rounded-full bg-emerald-600" /> Connected in desktop</span></div>
            </div>
          </section>

          <section id="assessment-list" className="scroll-mt-24 grid items-start gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(260px,.6fr)]">
            <div className="overflow-hidden rounded-2xl border border-white/[0.075] bg-[#0d0d0f]">
              <header className="flex flex-col justify-between gap-4 border-b border-white/[0.06] px-5 py-4 sm:flex-row sm:items-center sm:px-6">
                <div><div className="flex items-center gap-2"><h2 className="text-[12px] font-semibold text-zinc-200">Assessments</h2><span className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[9px] text-zinc-500">{assessments.length}</span></div><p className="mt-1 text-[9px] text-zinc-600">Projects, targets, and saved check history</p></div>
                <label className="relative block sm:w-[210px]"><Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-600" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find an assessment" className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#09090a] pl-9 pr-3 text-[10px] text-zinc-200 outline-none placeholder:text-zinc-700 focus:border-red-500/40" /></label>
              </header>

              {error && <p role="alert" className="mx-5 mt-4 rounded-lg border border-red-500/20 bg-red-500/[0.06] px-3 py-2 text-[10px] text-red-300 sm:mx-6">{error}</p>}
              {loading ? <p className="py-14 text-center text-[10px] text-zinc-600">Loading assessments…</p> : visibleAssessments.length === 0 ? (
                <div className="px-6 py-16 text-center"><div className="mx-auto mb-3 grid h-10 w-10 place-items-center rounded-xl border border-white/[0.07] bg-white/[0.025] text-zinc-600"><FolderKanban size={16} /></div><p className="text-xs text-zinc-400">No assessments yet</p><p className="mt-1 text-[10px] text-zinc-600">Create one to save your first target and settings.</p><button onClick={() => setShowForm(true)} className="mt-4 text-[10px] font-medium text-red-300 hover:text-red-200">Create assessment <span aria-hidden="true">→</span></button></div>
              ) : (
                <>
                  <div className="hidden grid-cols-[minmax(180px,1.3fr)_minmax(140px,1fr)_100px_70px] gap-4 border-b border-white/[0.045] px-6 py-2.5 text-[8px] font-semibold uppercase tracking-[.16em] text-zinc-700 sm:grid"><span>Assessment</span><span>Targets</span><span>Environment</span><span /></div>
                  {visibleAssessments.map((assessment) => {
                    const firstEnvironment = assessment.environments[0];
                    const targets = assessment.environments.flatMap((environment) => environment.targets.map(targetLabel));
                    return <button key={assessment.id} onClick={() => setSelected(assessment)} className="grid w-full grid-cols-1 gap-3 border-b border-white/[0.045] px-5 py-4 text-left transition hover:bg-white/[0.025] sm:grid-cols-[minmax(180px,1.3fr)_minmax(140px,1fr)_100px_70px] sm:items-center sm:gap-4 sm:px-6">
                      <span className="flex min-w-0 items-center gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-red-500/15 bg-red-500/[0.055] text-[10px] font-semibold text-red-300">{assessment.name.slice(0, 1).toUpperCase()}</span><span className="min-w-0"><span className="block truncate text-[11px] font-medium text-zinc-200">{assessment.name}</span><span className="mt-1 block truncate font-mono text-[9px] text-zinc-700">{assessment.id}</span></span></span>
                      <span className="flex min-w-0 items-center gap-2"><span className="w-14 text-[8px] uppercase tracking-wider text-zinc-700 sm:hidden">Targets</span><span className="truncate font-mono text-[9px] text-zinc-400">{targets.join(", ")}</span></span>
                      <span className="flex items-center gap-2"><span className="w-14 text-[8px] uppercase tracking-wider text-zinc-700 sm:hidden">Stage</span><span className="text-[9px] text-zinc-500">{firstEnvironment ? environmentLabel[firstEnvironment.kind] : "—"}</span></span>
                      <span className="flex items-center justify-between sm:justify-end"><StatusTag status={assessment.status} /><ChevronRight size={14} className="ml-3 text-zinc-700" /></span>
                    </button>;
                  })}
                </>
              )}
              <footer className="flex items-center justify-between gap-3 px-5 py-3 text-[8px] text-zinc-700 sm:px-6"><span>{isTauri() ? "Saved in your PostgreSQL database" : "Browser preview · sample data only"}</span><span className="hidden items-center gap-1.5 sm:flex"><Command size={10} /> redOps workspace</span></footer>
            </div>

            <aside className="rounded-2xl border border-white/[0.075] bg-[#0d0d0f] p-5">
              <p className="text-[9px] font-semibold uppercase tracking-[.18em] text-zinc-600">A saved check</p>
              <h2 className="mt-2 text-[13px] font-semibold text-zinc-200">What happens when you run one?</h2>
              <ol className="mt-5 space-y-4">
                <li className="flex gap-3"><span className="mt-0.5 text-[9px] font-semibold text-red-400">01</span><span><b className="block text-[10px] font-medium text-zinc-300">Use saved scope</b><span className="mt-1 block text-[9px] leading-relaxed text-zinc-600">The check only uses a target from this assessment.</span></span></li>
                <li className="flex gap-3"><span className="mt-0.5 text-[9px] font-semibold text-red-400">02</span><span><b className="block text-[10px] font-medium text-zinc-300">Try one connection</b><span className="mt-1 block text-[9px] leading-relaxed text-zinc-600">It checks whether one selected port accepts a connection.</span></span></li>
                <li className="flex gap-3"><span className="mt-0.5 text-[9px] font-semibold text-red-400">03</span><span><b className="block text-[10px] font-medium text-zinc-300">Keep the result</b><span className="mt-1 block text-[9px] leading-relaxed text-zinc-600">The outcome and time are saved in the assessment history.</span></span></li>
              </ol>
              <div className="mt-5 flex items-center justify-between border-t border-white/[0.06] pt-3 text-[9px] text-zinc-700"><span>Timeout</span><span>3 seconds</span></div>
            </aside>
          </section>

          <footer className="mt-8 flex items-center justify-between border-t border-white/[0.05] pt-4 text-[8px] uppercase tracking-[.12em] text-zinc-700"><span>redOps · Local-first security workspace</span><span className="flex items-center gap-1.5"><ShieldCheck size={11} className="text-emerald-800" /> Manual checks only</span></footer>
          </>}
        </main>
      </div>

      {showForm && <AssessmentForm onClose={() => setShowForm(false)} onCreate={createAssessment} />}
      {selected && <AssessmentDetails assessment={selected} onClose={() => setSelected(null)} onNetworkScanComplete={() => setAnalyticsRefresh((current) => current + 1)} />}
    </div>
  );
}
