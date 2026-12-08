import { useState, type FormEvent } from "react";
import { LockKeyhole, Plus, X } from "lucide-react";
import type {
  AssessmentEnvironment,
  AssessmentTarget,
  CreateAssessmentRequest,
  EnvironmentKind,
  ScanProfile,
  ScanTrigger,
  TargetKind,
} from "../types";
import { environmentLabel } from "../types";

type Props = {
  onClose: () => void;
  onCreate: (request: CreateAssessmentRequest) => Promise<void>;
};

// A new Development environment starts with a localhost example.
function newEnvironment(kind: EnvironmentKind): AssessmentEnvironment {
  return {
    kind,
    targets: [{
      kind: kind === "development" ? "localService" : "host",
      address: kind === "development" ? "localhost" : "",
      port: kind === "development" ? 3000 : null,
    }],
    trigger: kind === "development" ? "onChange" : "manual",
    profile: kind === "development" ? "focused" : "full",
  };
}

export default function AssessmentForm({ onClose, onCreate }: Props) {
  const [name, setName] = useState("");
  const [environments, setEnvironments] = useState<AssessmentEnvironment[]>([
    newEnvironment("development"),
  ]);
  const [authorized, setAuthorized] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Every environment needs one usable target before we let the user save.
  const valid = name.trim().length > 2 && authorized && environments.every((environment) => {
    const target = environment.targets[0];
    if (!target?.address.trim()) return false;
    if (target.kind === "localService") return target.port !== null && target.port > 0 && target.port <= 65535;
    if (target.kind === "network") return target.address.includes("/");
    return true;
  });

  function updateEnvironment(index: number, changes: Partial<AssessmentEnvironment>) {
    setEnvironments((current) => current.map((environment, i) =>
      i === index ? { ...environment, ...changes } : environment,
    ));
  }

  function changeTarget(index: number, changes: Partial<AssessmentTarget>) {
    const current = environments[index];
    updateEnvironment(index, {
      targets: [{ ...current.targets[0], ...changes }],
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || saving) return;

    setSaving(true);
    setError("");
    try {
      await onCreate({ name: name.trim(), environments, authorizationConfirmed: authorized });
    } catch (cause) {
      // Show the backend's message so the user knows what needs fixing.
      setError(cause instanceof Error ? cause.message : String(cause));
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section role="dialog" aria-modal="true" aria-labelledby="assessment-form-title" className="max-h-[92vh] w-full max-w-[660px] overflow-y-auto rounded-2xl border border-white/10 bg-[#111113] shadow-2xl shadow-black/70">
        <header className="flex items-start justify-between border-b border-white/[0.07] px-6 py-5">
          <div>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[.2em] text-red-400">New assessment</p>
            <h2 id="assessment-form-title" className="text-xl font-semibold tracking-tight text-white">Set up your workspace</h2>
          <p className="mt-1.5 text-sm text-zinc-500">Choose where you want checks to run.</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-2 text-zinc-500 hover:bg-white/[0.06] hover:text-white" aria-label="Close dialog"><X size={18} /></button>
        </header>

        <form onSubmit={submit} className="space-y-5 px-6 py-5">
          <label className="block">
            <span className="mb-2 block text-xs font-medium text-zinc-300">Assessment name</span>
            <input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. redOps" className="field" required minLength={3} />
          </label>

          <div className="space-y-3">
            {environments.map((environment, index) => {
              const target = environment.targets[0];
              return (
                <section key={environment.kind} className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <h3 className="text-xs font-semibold text-zinc-200">{environmentLabel[environment.kind]}</h3>
                      <p className="mt-1 text-[10px] text-zinc-600">This environment keeps its own target and trigger.</p>
                    </div>
                    {environments.length > 1 && <button type="button" onClick={() => setEnvironments((all) => all.filter((_, i) => i !== index))} className="text-[10px] text-zinc-600 hover:text-red-300">Remove</button>}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1.5 block text-[10px] text-zinc-500">Target type</span>
                      <select value={target.kind} onChange={(event) => {
                        const kind = event.target.value as TargetKind;
                        changeTarget(index, {
                          kind,
                          address: kind === "localService" ? "localhost" : "",
                          port: kind === "localService" ? 3000 : null,
                        });
                      }} className="field">
                        <option value="localService">Local service</option>
                        <option value="host">Host or website</option>
                        <option value="network">Network range</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-1.5 block text-[10px] text-zinc-500">{target.kind === "network" ? "Network range" : target.kind === "localService" ? "Local address" : "Host or IP address"}</span>
                      <input value={target.address} onChange={(event) => changeTarget(index, { address: event.target.value })} placeholder={target.kind === "network" ? "192.0.2.0/24" : target.kind === "localService" ? "localhost" : "staging.example.com"} className="field font-mono text-[12px]" required />
                    </label>

                    {target.kind !== "network" && (
                      <label className="block">
                        <span className="mb-1.5 block text-[10px] text-zinc-500">Port {target.kind === "host" ? "(optional)" : ""}</span>
                        <input type="number" min="1" max="65535" value={target.port ?? ""} onChange={(event) => changeTarget(index, { port: event.target.value ? Number(event.target.value) : null })} placeholder={target.kind === "localService" ? "3000" : "Any"} className="field font-mono text-[12px]" required={target.kind === "localService"} />
                      </label>
                    )}
                    <label className="block">
                      <span className="mb-1.5 block text-[10px] text-zinc-500">Preferred start</span>
                      <select value={environment.trigger} onChange={(event) => updateEnvironment(index, { trigger: event.target.value as ScanTrigger })} className="field">
                        <option value="manual">Manually</option>
                        <option value="onChange">After each code change</option>
                        <option value="onCommit">After each commit</option>
                        <option value="onPush">After each push</option>
                        <option value="daily">Daily</option>
                      </select>
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="mb-1.5 block text-[10px] text-zinc-500">Saved scan profile</span>
                      <select value={environment.profile} onChange={(event) => updateEnvironment(index, { profile: event.target.value as ScanProfile })} className="field">
                        <option value="focused">Focused checks · saved only</option>
                        <option value="full">Full scan · saved only</option>
                      </select>
                    </label>
                  </div>
                  <p className="mt-3 flex items-center gap-1.5 text-[10px] text-zinc-600"><LockKeyhole size={11} /> Preferences are saved. Scheduling and full scans are not active yet.</p>
                </section>
              );
            })}
          </div>

          {environments.length < 2 && <button type="button" onClick={() => setEnvironments((all) => [...all, newEnvironment("staging")])} className="inline-flex items-center gap-1.5 text-[11px] font-medium text-red-300 hover:text-red-200"><Plus size={13} /> Add Staging</button>}

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-red-500/15 bg-red-500/[0.045] p-3.5">
            <input type="checkbox" checked={authorized} onChange={(event) => setAuthorized(event.target.checked)} className="mt-0.5 accent-red-500" />
            <span className="text-xs leading-relaxed text-zinc-400">I have permission to check every target in this assessment.</span>
          </label>

          {error && <p role="alert" className="rounded-lg border border-red-500/20 bg-red-500/[0.06] px-3 py-2 text-xs text-red-300">{error}</p>}

          <footer className="flex items-center justify-between border-t border-white/[0.07] pt-4">
            <span className="text-[10px] text-zinc-600">Saving won’t start a scan.</span>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="rounded-lg border border-white/10 px-4 py-2.5 text-xs font-medium text-zinc-400 hover:bg-white/[0.05] hover:text-white">Cancel</button>
              <button type="submit" disabled={!valid || saving} className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"><Plus size={14} /> {saving ? "Saving…" : "Save assessment"}</button>
            </div>
          </footer>
        </form>
      </section>
    </div>
  );
}
