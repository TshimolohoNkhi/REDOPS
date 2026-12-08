import { useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { Activity, Clock3, Play, ShieldCheck, X } from "lucide-react";
import type { Assessment, AssessmentEnvironment, AssessmentTarget, ScanRun } from "../types";
import { environmentLabel, targetLabel, triggerLabel } from "../types";

type Props = { assessment: Assessment; onClose: () => void };

const resultStyle: Record<ScanRun["outcome"], string> = {
  open: "text-emerald-300",
  closed: "text-zinc-300",
  timedOut: "text-amber-300",
  unreachable: "text-red-300",
};

const resultLabel: Record<ScanRun["outcome"], string> = {
  open: "Port accepted a connection",
  closed: "Port refused the connection",
  timedOut: "No response before timeout",
  unreachable: "Target could not be reached",
};

export default function AssessmentDetails({ assessment, onClose }: Props) {
  const [runs, setRuns] = useState<ScanRun[]>([]);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState("");
  const [error, setError] = useState("");

  // Load past results when this assessment is opened.
  useEffect(() => {
    if (!isTauri()) return;
    setLoading(true);
    invoke<ScanRun[]>("list_scan_runs", { assessmentId: assessment.id })
      .then(setRuns)
      .catch((cause) => setError(String(cause)))
      .finally(() => setLoading(false));
  }, [assessment.id]);

  async function checkTarget(environment: AssessmentEnvironment, target: AssessmentTarget, targetIndex: number) {
    if (!isTauri()) {
      setError("Run endpoint checks in the redOps desktop app.");
      return;
    }

    const runningKey = `${environment.kind}-${targetIndex}`;
    setRunning(runningKey);
    setError("");
    try {
      // Rust checks this exact saved host and port, then records the result in PostgreSQL.
      const run = await invoke<ScanRun>("run_target_check", {
        request: {
          assessmentId: assessment.id,
          environment: environment.kind,
          targetIndex,
        },
      });
      setRuns((current) => [run, ...current]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setRunning("");
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section role="dialog" aria-modal="true" aria-labelledby="assessment-details-title" className="max-h-[92vh] w-full max-w-[720px] overflow-y-auto rounded-2xl border border-white/10 bg-[#101012] shadow-2xl shadow-black/70">
        <header className="flex items-start justify-between border-b border-white/[0.07] px-6 py-5">
          <div>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[.2em] text-red-400">Assessment · {assessment.id.slice(0, 8)}</p>
            <h2 id="assessment-details-title" className="text-xl font-semibold tracking-tight text-white">{assessment.name}</h2>
            <p className="mt-1.5 text-sm text-zinc-500">Your saved targets, settings, and check history.</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-2 text-zinc-500 hover:bg-white/[0.06] hover:text-white" aria-label="Close dialog"><X size={18} /></button>
        </header>

        <div className="space-y-6 px-6 py-5">
          <div className="rounded-xl border border-amber-500/15 bg-amber-500/[0.035] p-4">
            <p className="flex items-center gap-2 text-xs font-medium text-amber-200"><Activity size={14} /> Endpoint check only</p>
            <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-500">This makes one short connection attempt to the selected host and port. It does not test for vulnerabilities or run exploits.</p>
          </div>

          <section>
            <div className="mb-3 flex items-center justify-between"><h3 className="text-[11px] font-semibold uppercase tracking-[.16em] text-zinc-400">Environments</h3><span className="text-[10px] text-zinc-600">{assessment.environments.length} configured</span></div>
            <div className="space-y-3">
              {assessment.environments.map((environment) => (
                <article key={environment.kind} className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div><h4 className="text-xs font-semibold text-zinc-200">{environmentLabel[environment.kind]}</h4><p className="mt-1 text-[10px] text-zinc-600">Preferred start: {triggerLabel[environment.trigger].toLowerCase()} · {environment.profile} profile</p></div>
                    <span className="rounded-full border border-white/10 px-2.5 py-1 text-[9px] uppercase tracking-wider text-zinc-500">{environment.targets.length} target{environment.targets.length === 1 ? "" : "s"}</span>
                  </div>
                  <div className="space-y-2">
                    {environment.targets.map((target, targetIndex) => {
                      const runningKey = `${environment.kind}-${targetIndex}`;
                      const supported = target.kind !== "network" && target.port !== null;
                      return <div key={`${target.kind}-${target.address}-${target.port}`} className="flex flex-col gap-3 rounded-lg border border-white/[0.06] bg-black/20 px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                        <div><code className="text-[11px] text-zinc-300">{targetLabel(target)}</code><p className="mt-1 text-[9px] text-zinc-600">{target.kind === "network" ? "Network range" : target.kind === "localService" ? "Local service" : "Host"}</p></div>
                        <button disabled={!supported || running !== ""} onClick={() => checkTarget(environment, target, targetIndex)} className="inline-flex items-center justify-center gap-2 rounded-lg border border-red-500/20 bg-red-500/[0.08] px-3 py-2 text-[10px] font-medium text-red-200 transition hover:bg-red-500/[0.14] disabled:cursor-not-allowed disabled:opacity-40">
                          <Play size={12} /> {running === runningKey ? "Checking…" : supported ? "Check this port" : "Range check later"}
                        </button>
                      </div>;
                    })}
                  </div>
                </article>
              ))}
            </div>
          </section>

          {error && <p role="alert" className="rounded-lg border border-red-500/20 bg-red-500/[0.06] px-3 py-2 text-xs text-red-300">{error}</p>}

          <section>
            <div className="mb-3 flex items-center justify-between"><h3 className="text-[11px] font-semibold uppercase tracking-[.16em] text-zinc-400">Check history</h3><span className="text-[10px] text-zinc-600">{runs.length} saved</span></div>
            {loading ? <p className="py-5 text-center text-[11px] text-zinc-600">Loading saved checks…</p> : runs.length === 0 ? <div className="rounded-xl border border-dashed border-white/10 px-4 py-7 text-center"><Clock3 size={17} className="mx-auto mb-2 text-zinc-700" /><p className="text-xs text-zinc-500">No checks yet</p><p className="mt-1 text-[10px] text-zinc-700">Run an endpoint check to start this history.</p></div> : (
              <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-black/15">
                {runs.map((run) => <article key={run.id} className="flex items-center justify-between gap-3 px-4 py-3"><div><p className={`text-[11px] font-medium ${resultStyle[run.outcome]}`}>{resultLabel[run.outcome]}</p><p className="mt-1 text-[9px] text-zinc-600">{environmentLabel[run.environment]} · {run.target}:{run.port} · {new Date(run.createdAt * 1000).toLocaleString()}</p></div><span className="shrink-0 text-[9px] text-zinc-700">{run.durationMs} ms</span></article>)}
              </div>
            )}
          </section>

          <p className="flex items-center gap-2 border-t border-white/[0.06] pt-4 text-[10px] text-zinc-600"><ShieldCheck size={13} className="text-emerald-700" /> {isTauri() ? "Results are stored in your PostgreSQL database." : "Browser preview results are not saved to PostgreSQL."}</p>
        </div>
      </section>
    </div>
  );
}
