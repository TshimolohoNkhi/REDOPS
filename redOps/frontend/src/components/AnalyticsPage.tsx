import { useMemo } from "react";
import { Activity, ArrowUpRight, BarChart3, CircleHelp } from "lucide-react";
import type { Assessment, NetworkDiscoveryRun } from "../types";
import { environmentLabel, potentialPlaintextService, serviceLabel } from "../types";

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

  // Use only the newest saved scan for each assessment, environment, and range.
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
    const plaintextServices = latestByRange.reduce(
      (sum, run) => sum + run.hosts.reduce(
        (hostSum, host) => hostSum + host.results.filter(
          (result) => result.outcome === "open" && potentialPlaintextService(result.port, result.service) !== null,
        ).length,
        0,
      ),
      0,
    );
    return { devices, openPorts, plaintextServices };
  }, [latestByRange]);

  const commonServices = useMemo(() => {
    const counts = new Map<string, number>();
    for (const run of latestByRange) {
      for (const host of run.hosts) {
        for (const result of host.results) {
          if (result.outcome !== "open") continue;
          const service = serviceLabel(result.port, result.service);
          counts.set(service, (counts.get(service) ?? 0) + 1);
        }
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [latestByRange]);

  const chartRuns = [...runs].sort((a, b) => a.createdAt - b.createdAt).slice(-8);
  const highestDeviceCount = Math.max(1, ...chartRuns.map((run) => run.hosts.filter((host) => host.responded).length));
  const chartPoints = chartRuns.map((run, index) => {
    const x = chartRuns.length === 1 ? 370 : 54 + (index * 632) / (chartRuns.length - 1);
    const devices = run.hosts.filter((host) => host.responded).length;
    const y = 180 - (devices / highestDeviceCount) * 140;
    return { run, x, y, devices };
  });
  const hasResults = runs.length > 0;

  return (
    <div>
      <section className="mb-7">
        <p className="mb-3 flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[.2em] text-red-400"><span className="h-px w-6 bg-red-500" /> Workspace / Analytics</p>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div><h1 className="text-[25px] font-semibold leading-tight tracking-[-.035em] text-white sm:text-[32px]">What did the scans find?</h1><p className="mt-3 max-w-[620px] text-[11px] leading-relaxed text-zinc-500">A summary of saved network scans and how the results change over time.</p></div>
          <div className="flex items-center gap-2 text-[9px] text-zinc-600"><Activity size={12} className="text-red-400" /> Uses saved scan history</div>
        </div>
      </section>

      {error && <p role="alert" className="mb-5 rounded-lg border border-red-500/20 bg-red-500/[0.06] px-3 py-2 text-xs text-red-300">Could not load scan analytics: {error}</p>}

      {loading ? <p className="py-16 text-center text-xs text-zinc-500">Loading saved scan results…</p> : !hasResults ? (
        <div className="border-y border-white/[0.07] py-16 text-center">
          <BarChart3 size={21} className="mx-auto mb-4 text-zinc-600" />
          <h2 className="text-sm font-medium text-zinc-300">No scan data to summarize yet</h2>
          <p className="mx-auto mt-2 max-w-[410px] text-[11px] leading-relaxed text-zinc-600">Run a network range scan from an assessment. Analytics will show which devices replied, which checked ports were open, and how later scans compare.</p>
        </div>
      ) : <>
        <section aria-label="Latest scan totals" className="mb-8 grid grid-cols-2 border-y border-white/[0.08] py-4 sm:grid-cols-5">
          <Summary label="Assessments" value={assessments.length} note="Saved workspaces" />
          <Summary label="Ranges scanned" value={latestByRange.length} note="Latest result per range" />
          <Summary label="Devices replied" value={totals.devices} note="Across latest scans" />
          <Summary label="Open ports" value={totals.openPorts} note="Across latest scans" />
          <Summary label="Plaintext to review" value={totals.plaintextServices} note="Possible clear-text services" />
        </section>

        <section className="grid gap-9 border-b border-white/[0.08] pb-8 xl:grid-cols-[minmax(0,1.55fr)_minmax(280px,.75fr)]">
          <div>
            <div className="mb-4 flex items-start justify-between gap-3"><div><h2 className="text-[12px] font-semibold text-zinc-200">Devices replying over time</h2><p className="mt-1 text-[10px] text-zinc-600">Most recent 8 network scans</p></div><span className="text-[9px] text-zinc-700">Devices</span></div>
            <svg role="img" aria-label="Line graph showing how many devices replied to each recent network scan" viewBox="0 0 720 230" className="h-[220px] w-full overflow-visible">
              {[...new Set([0, Math.ceil(highestDeviceCount / 2), highestDeviceCount])].map((value) => {
                const y = 180 - (value / highestDeviceCount) * 140;
                return <g key={value}><line x1="48" y1={y} x2="698" y2={y} stroke="rgba(255,255,255,.08)" strokeDasharray="3 5" /><text x="36" y={y + 3} textAnchor="end" fill="#71717a" fontSize="9">{value}</text></g>;
              })}
              {chartPoints.length > 1 && <polygon points={`48,180 ${chartPoints.map((point) => `${point.x},${point.y}`).join(" ")} ${chartPoints[chartPoints.length - 1].x},180`} fill="rgba(239,68,68,.08)" />}
              {chartPoints.length > 1 && <polyline points={chartPoints.map((point) => `${point.x},${point.y}`).join(" ")} fill="none" stroke="#ef4444" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />}
              {chartPoints.map(({ run, x, y, devices }) => <g key={run.id}>
                <circle cx={x} cy={y} r="4" fill="#f87171" stroke="#18181b" strokeWidth="2" />
                <text x={x} y={y - 10} textAnchor="middle" fill="#d4d4d8" fontSize="9">{devices}</text>
                <text x={x} y="207" textAnchor="middle" fill="#71717a" fontSize="8">{new Date(run.createdAt * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</text>
              </g>)}
            </svg>
            <p className="mt-1 text-[9px] text-zinc-700">A device counts when a checked port accepted or refused a connection.</p>
          </div>

          <div className="border-t border-white/[0.06] pt-5 xl:border-l xl:border-t-0 xl:pl-7 xl:pt-0">
            <div className="mb-5 flex items-start justify-between gap-2"><div><h2 className="text-[12px] font-semibold text-zinc-200">Open ports by service</h2><p className="mt-1 text-[10px] text-zinc-600">Confirmed responses and likely port labels</p></div><CircleHelp size={14} className="shrink-0 text-zinc-600" /></div>
            {commonServices.length === 0 ? <p className="py-8 text-[10px] text-zinc-600">No open ports in the latest scans.</p> : <div className="space-y-4">{commonServices.slice(0, 7).map(([service, count]) => {
              const max = commonServices[0][1];
              return <div key={service}>
                <div className="mb-1.5 flex items-center justify-between text-[10px]"><span className="text-zinc-300">{service}</span><span className="tabular-nums text-zinc-600">{count}</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-white/[0.05]"><div className="h-full rounded-full bg-gradient-to-r from-red-800 to-red-400" style={{ width: `${(count / max) * 100}%` }} /></div>
              </div>;
            })}</div>}
            <p className="mt-6 border-t border-white/[0.06] pt-3 text-[9px] leading-relaxed text-zinc-700">A detected service answered a protocol check. A “Likely” label is based on the port number. Neither confirms software versions.</p>
          </div>
        </section>

        <section className="mt-7">
          <header className="mb-2 flex items-end justify-between"><div><h2 className="text-[12px] font-semibold text-zinc-200">Latest result per range</h2><p className="mt-1 text-[9px] text-zinc-600">Open a row to see its full scan history.</p></div><ArrowUpRight size={14} className="text-zinc-600" /></header>
          <div className="hidden grid-cols-[minmax(180px,1fr)_minmax(150px,1fr)_120px_110px_20px] gap-3 border-b border-white/[0.07] py-2 text-[8px] font-semibold uppercase tracking-[.14em] text-zinc-700 sm:grid"><span>Network range</span><span>Assessment</span><span>Devices</span><span>Open ports</span><span /></div>
          <div className="divide-y divide-white/[0.05]">{latestByRange.map((run) => {
            const assessment = assessments.find((item) => item.id === run.assessmentId);
            const devices = run.hosts.filter((host) => host.responded);
            const openPorts = devices.reduce((sum, host) => sum + host.results.filter((result) => result.outcome === "open").length, 0);
            return <button key={`${run.assessmentId}:${run.environment}:${run.range}`} onClick={() => assessment && onOpenAssessment(assessment)} className="grid w-full gap-2 py-3 text-left transition hover:bg-white/[0.02] sm:grid-cols-[minmax(180px,1fr)_minmax(150px,1fr)_120px_110px_20px] sm:items-center sm:gap-3">
              <span className="font-mono text-[10px] text-zinc-300">{run.range}<span className="ml-2 text-[8px] text-zinc-600 sm:hidden">{environmentLabel[run.environment]}</span></span>
              <span className="truncate text-[9px] text-zinc-500">{assessmentNames.get(run.assessmentId) ?? "Assessment"} · {environmentLabel[run.environment]} · {new Date(run.createdAt * 1000).toLocaleDateString()}</span>
              <span className="text-[9px] text-zinc-500">{devices.length} replied</span>
              <span className="text-[9px] text-zinc-500">{openPorts} open</span>
              <ArrowUpRight size={12} className="hidden text-zinc-700 sm:block" />
            </button>;
          })}</div>
        </section>
      </>}
    </div>
  );
}

function Summary({ label, value, note }: { label: string; value: number; note: string }) {
  return <div className="border-r border-white/[0.06] px-3 py-1 first:pl-0 last:border-0 sm:px-5">
    <p className="text-[8px] font-semibold uppercase tracking-[.12em] text-zinc-600">{label}</p>
    <p className="mt-1.5 text-[21px] font-semibold tabular-nums tracking-tight text-white">{value}</p>
    <p className="mt-1 text-[8px] text-zinc-700">{note}</p>
  </div>;
}
