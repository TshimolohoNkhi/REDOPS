import { useMemo } from "react";
import type { ReactNode } from "react";
import { Activity, ArrowUpRight, BarChart3, CircleHelp, Network, Radio, Waypoints } from "lucide-react";
import type { Assessment, NetworkDiscoveryRun } from "../types";
import { environmentLabel, likelyServiceForPort } from "../types";

type Props = {
  assessments: Assessment[];
  runs: NetworkDiscoveryRun[];
  loading: boolean;
  error: string;
  onOpenAssessment: (assessment: Assessment) => void;
};

export default function AnalyticsPage({ assessments, runs, loading, error, onOpenAssessment }: Props) {
  const assessmentNames = useMemo(
    () => new Map(assessments.map((assessment) => [assessment.id, assessment.name])),
    [assessments],
  );

  // Keep the latest result for each saved range so totals do not count old scans twice.
  const latestByRange = useMemo(() => {
    const newestFirst = [...runs].sort((a, b) => b.createdAt - a.createdAt);
    const seen = new Set<string>();
    return newestFirst.filter((run) => {
      const key = `${run.assessmentId}:${run.environment}:${run.range}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [runs]);

  const totals = useMemo(() => {
    const devices = latestByRange.reduce(
      (sum, run) => sum + run.hosts.filter((host) => host.responded).length,
      0,
    );
    const openPorts = latestByRange.reduce(
      (sum, run) => sum + run.hosts.reduce(
        (hostSum, host) => hostSum + host.results.filter((result) => result.outcome === "open").length,
        0,
      ),
      0,
    );
    return { devices, openPorts };
  }, [latestByRange]);

  const commonServices = useMemo(() => {
    const counts = new Map<string, number>();
    for (const run of latestByRange) {
      for (const host of run.hosts) {
        for (const result of host.results) {
          if (result.outcome !== "open") continue;
          const service = likelyServiceForPort(result.port);
          counts.set(service, (counts.get(service) ?? 0) + 1);
        }
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [latestByRange]);

  const chartRuns = [...runs].sort((a, b) => a.createdAt - b.createdAt).slice(-8);
  const highestDeviceCount = Math.max(1, ...chartRuns.map((run) => run.hosts.filter((host) => host.responded).length));
  const hasResults = runs.length > 0;

  return (
    <div>
      <section className="mb-8">
        <p className="mb-3 flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[.2em] text-red-400"><span className="h-px w-6 bg-red-500" /> Workspace / Analytics</p>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div><h1 className="text-[25px] font-semibold leading-tight tracking-[-.035em] text-white sm:text-[32px]">What did the scans find?</h1><p className="mt-3 max-w-[620px] text-[11px] leading-relaxed text-zinc-500">A summary of the latest saved network scan for each range, plus how scan results change over time.</p></div>
          <div className="flex items-center gap-2 rounded-lg border border-white/[0.07] bg-[#0e0e10] px-3 py-2 text-[9px] text-zinc-500"><Activity size={12} className="text-red-400" /> Based on saved scan history</div>
        </div>
      </section>

      {error && <p role="alert" className="mb-5 rounded-lg border border-red-500/20 bg-red-500/[0.06] px-3 py-2 text-xs text-red-300">Could not load scan analytics: {error}</p>}

      {loading ? <div className="rounded-2xl border border-white/[0.07] bg-[#0d0d0f] px-6 py-16 text-center text-xs text-zinc-500">Loading saved scan results…</div> : !hasResults ? (
        <div className="rounded-2xl border border-dashed border-white/10 bg-[#0d0d0f] px-6 py-16 text-center">
          <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-xl border border-white/[0.08] bg-white/[0.025] text-zinc-500"><BarChart3 size={19} /></div>
          <h2 className="text-sm font-medium text-zinc-300">No scan data to summarize yet</h2>
          <p className="mx-auto mt-2 max-w-[410px] text-[11px] leading-relaxed text-zinc-600">Run a network range scan from an assessment. Analytics will show which devices replied, which checked ports were open, and how later scans compare.</p>
        </div>
      ) : <>
        <section className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric icon={<Waypoints size={15} />} label="Assessments" value={assessments.length} note="Saved workspaces" />
          <Metric icon={<Network size={15} />} label="Ranges scanned" value={latestByRange.length} note="Latest result per range" />
          <Metric icon={<Radio size={15} />} label="Devices replied" value={totals.devices} note="Across latest range scans" />
          <Metric icon={<Activity size={15} />} label="Open ports" value={totals.openPorts} note="Across latest range scans" />
        </section>

        <section className="mb-5 grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(280px,.8fr)]">
          <article className="rounded-2xl border border-white/[0.075] bg-[#0d0d0f] p-5 sm:p-6">
            <div className="mb-5 flex items-start justify-between gap-3"><div><h2 className="text-[12px] font-semibold text-zinc-200">Devices replying over time</h2><p className="mt-1 text-[10px] text-zinc-600">Most recent 8 network scans</p></div><BarChart3 size={15} className="text-red-400" /></div>
            {chartRuns.length === 0 ? <p className="py-10 text-center text-[10px] text-zinc-600">No scan history yet.</p> : <div className="flex h-[190px] items-end gap-3 border-b border-white/[0.07] px-2 pt-4">{chartRuns.map((run) => {
              const devices = run.hosts.filter((host) => host.responded).length;
              const height = Math.max(5, (devices / highestDeviceCount) * 100);
              return <div key={run.id} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2" title={`${run.range}: ${devices} devices replied`}>
                <span className="text-[9px] text-zinc-500">{devices}</span>
                <div className="w-full max-w-12 rounded-t-md bg-gradient-to-t from-red-700/70 to-red-400/90 transition-all" style={{ height: `${height}%` }} />
                <span className="w-full truncate text-center text-[8px] text-zinc-700">{new Date(run.createdAt * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
              </div>;
            })}</div>}
            <p className="mt-3 text-[9px] text-zinc-700">A device counts when one of the checked ports accepted or refused a connection.</p>
          </article>

          <article className="rounded-2xl border border-white/[0.075] bg-[#0d0d0f] p-5 sm:p-6">
            <div className="mb-4 flex items-start justify-between"><div><h2 className="text-[12px] font-semibold text-zinc-200">Common open-port labels</h2><p className="mt-1 text-[10px] text-zinc-600">Likely service based on the port number</p></div><CircleHelp size={14} className="text-zinc-600" /></div>
            {commonServices.length === 0 ? <p className="py-8 text-center text-[10px] text-zinc-600">No open ports in the latest scans.</p> : <div className="space-y-3">{commonServices.slice(0, 7).map(([service, count]) => {
              const max = commonServices[0][1];
              return <div key={service}><div className="mb-1.5 flex items-center justify-between text-[10px]"><span className="text-zinc-300">{service}</span><span className="text-zinc-600">{count}</span></div><div className="h-1.5 overflow-hidden rounded-full bg-white/[0.05]"><div className="h-full rounded-full bg-red-500/75" style={{ width: `${(count / max) * 100}%` }} /></div></div>;
            })}</div>}
            <p className="mt-5 border-t border-white/[0.06] pt-3 text-[9px] leading-relaxed text-zinc-700">These labels are based on common port assignments. They don’t confirm which software or version is actually running.</p>
          </article>
        </section>

        <section className="overflow-hidden rounded-2xl border border-white/[0.075] bg-[#0d0d0f]">
          <header className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4 sm:px-6"><div><h2 className="text-[12px] font-semibold text-zinc-200">Latest results by range</h2><p className="mt-1 text-[9px] text-zinc-600">Older scans are kept in each assessment’s history.</p></div><ArrowUpRight size={14} className="text-zinc-600" /></header>
          <div className="divide-y divide-white/[0.05]">{latestByRange.map((run) => {
            const assessment = assessments.find((item) => item.id === run.assessmentId);
            const devices = run.hosts.filter((host) => host.responded);
            const openPorts = devices.reduce((sum, host) => sum + host.results.filter((result) => result.outcome === "open").length, 0);
            return <button key={`${run.assessmentId}:${run.environment}:${run.range}`} onClick={() => assessment && onOpenAssessment(assessment)} className="grid w-full gap-3 px-5 py-4 text-left transition hover:bg-white/[0.025] sm:grid-cols-[minmax(180px,1fr)_minmax(150px,1fr)_120px_110px_24px] sm:items-center sm:px-6">
              <span className="min-w-0"><span className="block truncate font-mono text-[10px] text-zinc-300">{run.range}</span><span className="mt-1 block truncate text-[9px] text-zinc-600">{assessmentNames.get(run.assessmentId) ?? "Assessment"} · {environmentLabel[run.environment]}</span></span>
              <span className="text-[9px] text-zinc-500">{new Date(run.createdAt * 1000).toLocaleString()}</span>
              <span className="text-[9px] text-zinc-500">{devices.length} devices replied</span>
              <span className="text-[9px] text-zinc-500">{openPorts} open ports</span>
              <ArrowUpRight size={13} className="hidden text-zinc-700 sm:block" />
            </button>;
          })}</div>
        </section>
      </>}
    </div>
  );
}

function Metric({ icon, label, value, note }: { icon: ReactNode; label: string; value: number; note: string }) {
  return <article className="rounded-xl border border-white/[0.075] bg-[#0d0d0f] p-4"><div className="flex items-center justify-between text-zinc-500"><span className="text-[9px] font-semibold uppercase tracking-[.14em]">{label}</span>{icon}</div><p className="mt-4 text-[23px] font-semibold tracking-tight text-white">{value}</p><p className="mt-1 text-[9px] text-zinc-600">{note}</p></article>;
}
