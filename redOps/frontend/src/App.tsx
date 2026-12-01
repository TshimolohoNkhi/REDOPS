import { useMemo, useState, type FormEvent } from "react";
import {
  Activity, ArrowRight, Check, ChevronDown, ChevronRight, CircleHelp,
  Clock3, Command, FileCheck2, Filter, FolderKanban, Gauge,
  LockKeyhole, Menu, Plus, Radio, Search, Shield, ShieldAlert,
  ShieldCheck, SlidersHorizontal, SquareTerminal, X,
} from "lucide-react";

type Status = "Draft" | "Planned" | "Completed";
type Assessment = {
  id: string;
  name: string;
  objective: string;
  scope: string;
  status: Status;
  updated: string;
};

const demoAssessments: Assessment[] = [
  { id: "RA-024", name: "Internal network review", objective: "Validate segmentation and exposed services", scope: "192.0.2.0/24", status: "Planned", updated: "Today, 10:42 AM" },
  { id: "RA-023", name: "Lab edge validation", objective: "Review perimeter controls in the test lab", scope: "198.51.100.16/28", status: "Draft", updated: "Yesterday" },
  { id: "RA-022", name: "Branch office baseline", objective: "Document approved assets and test boundaries", scope: "203.0.113.0/27", status: "Completed", updated: "Nov 24, 2026" },
];

const statusStyle: Record<Status, string> = {
  Draft: "border-white/10 bg-white/[0.04] text-zinc-400",
  Planned: "border-red-500/20 bg-red-500/[0.09] text-red-300",
  Completed: "border-emerald-500/20 bg-emerald-500/[0.08] text-emerald-300",
};

function Brand() {
  return <div className="flex items-center gap-3"><div className="grid h-9 w-9 place-items-center rounded-lg bg-red-600 text-[17px] font-black tracking-[-.08em] text-white shadow-[0_0_24px_rgba(220,38,38,.28)]">R</div><div><div className="text-[15px] font-bold tracking-tight text-white">red<span className="text-red-500">Ops</span></div><div className="mt-1 text-[9px] font-medium uppercase tracking-[.2em] text-zinc-600">Security workspace</div></div></div>;
}

function StatusPill({ status }: { status: Status }) {
  const Icon = status === "Completed" ? ShieldCheck : status === "Planned" ? Clock3 : FileCheck2;
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${statusStyle[status]}`}><Icon size={12} />{status}</span>;
}

function Metric({ label, value, hint, icon: Icon, accent = false }: { label: string; value: string; hint: string; icon: typeof Gauge; accent?: boolean }) {
  return <article className="relative overflow-hidden rounded-xl border border-white/[0.075] bg-[#0e0e10] p-4 sm:p-5"><div className="absolute right-0 top-0 h-20 w-24 bg-[radial-gradient(ellipse_at_top_right,rgba(220,38,38,.07),transparent_70%)]" /><div className="relative flex items-center justify-between"><span className="text-[10px] font-medium text-zinc-500">{label}</span><Icon size={15} className={accent ? "text-red-400" : "text-zinc-700"} /></div><div className={`relative mt-3 text-[27px] font-semibold leading-none tracking-[-.04em] ${accent ? "text-red-300" : "text-zinc-100"}`}>{value}</div><p className="relative mt-2.5 text-[9px] text-zinc-700">{hint}</p></article>;
}

function CreateAssessment({ onClose, onCreate }: { onClose: () => void; onCreate: (item: Assessment) => void }) {
  const [name, setName] = useState("");
  const [objective, setObjective] = useState("");
  const [scope, setScope] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const valid = name.trim().length > 2 && scope.trim().length > 0 && authorized;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid) return;
    onCreate({ id: `RA-${String(Date.now()).slice(-3)}`, name: name.trim(), objective: objective.trim() || "Assessment objective to be defined", scope: scope.trim(), status: "Draft", updated: "Just now" });
  }
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
    <section role="dialog" aria-modal="true" aria-labelledby="modal-title" className="w-full max-w-[520px] overflow-hidden rounded-2xl border border-white/10 bg-[#111113] shadow-2xl shadow-black/70">
      <div className="flex items-start justify-between border-b border-white/[0.07] px-6 py-5"><div><p className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.2em] text-red-400"><span className="h-1.5 w-1.5 rounded-full bg-red-500" /> New workspace item</p><h2 id="modal-title" className="text-xl font-semibold tracking-tight text-white">Create assessment</h2><p className="mt-1.5 text-sm text-zinc-500">Start by defining the authorized scope.</p></div><button onClick={onClose} className="rounded-lg p-2 text-zinc-500 hover:bg-white/[0.06] hover:text-white" aria-label="Close dialog"><X size={18} /></button></div>
      <form onSubmit={submit} className="space-y-5 px-6 py-5">
        <label className="block"><span className="mb-2 block text-xs font-medium text-zinc-300">Assessment name <b className="text-red-400">*</b></span><input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Internal network review" className="field" required minLength={3} /></label>
        <label className="block"><span className="mb-2 block text-xs font-medium text-zinc-300">Objective</span><textarea value={objective} onChange={(e) => setObjective(e.target.value)} placeholder="What do you want this assessment to validate?" rows={3} className="field resize-none" /></label>
        <label className="block"><span className="mb-2 block text-xs font-medium text-zinc-300">Authorized scope <b className="text-red-400">*</b></span><input value={scope} onChange={(e) => setScope(e.target.value)} placeholder="IP, hostname, or CIDR range" className="field font-mono text-[13px]" required /><span className="mt-2 flex items-center gap-1.5 text-[11px] text-zinc-600"><LockKeyhole size={12} /> Scope is recorded for planning only in this preview.</span></label>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-red-500/15 bg-red-500/[0.045] p-3.5"><input type="checkbox" checked={authorized} onChange={(e) => setAuthorized(e.target.checked)} className="mt-0.5 accent-red-500" /><span className="text-xs leading-relaxed text-zinc-400">I confirm I have authorization to assess the assets listed in this scope.</span></label>
        <div className="flex items-center justify-between border-t border-white/[0.07] pt-4"><span className="text-[11px] text-zinc-600">Local draft only. No tests will run.</span><div className="flex gap-2"><button type="button" onClick={onClose} className="rounded-lg border border-white/10 px-4 py-2.5 text-xs font-medium text-zinc-400 hover:bg-white/[0.05] hover:text-white">Cancel</button><button type="submit" disabled={!valid} className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"><Plus size={14} /> Create draft</button></div></div>
      </form>
    </section>
  </div>;
}

export default function App() {
  const [section, setSection] = useState("Overview");
  const [assessments, setAssessments] = useState(demoAssessments);
  const [query, setQuery] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const filtered = useMemo(() => assessments.filter((item) => `${item.name} ${item.objective} ${item.scope} ${item.status}`.toLowerCase().includes(query.toLowerCase())), [assessments, query]);
  function addAssessment(item: Assessment) { setAssessments((all) => [item, ...all]); setShowModal(false); setSection("Assessments"); }

  return <div className="min-h-screen bg-[#09090a] text-zinc-100 selection:bg-red-500/30">
    {mobileNav && <button className="fixed inset-0 z-30 bg-black/70 md:hidden" aria-label="Close navigation" onClick={() => setMobileNav(false)} />}
    <aside className={`fixed inset-y-0 left-0 z-40 flex w-[250px] flex-col border-r border-white/[0.065] bg-[#0d0d0f] transition-transform md:translate-x-0 ${mobileNav ? "translate-x-0" : "-translate-x-full md:translate-x-0"}`}>
      <div className="flex h-[74px] items-center border-b border-white/[0.065] px-5"><Brand /><button onClick={() => setMobileNav(false)} className="ml-auto p-1 text-zinc-500 md:hidden" aria-label="Close"><X size={17} /></button></div>
      <div className="px-3 pt-5"><button className="flex w-full items-center gap-2 rounded-lg border border-white/[0.08] bg-[#141416] px-3 py-2.5 text-left text-xs text-zinc-300"><span className="grid h-6 w-6 place-items-center rounded-md bg-red-500/10 text-red-400"><Gauge size={13} /></span><span className="flex-1 font-medium">Personal workspace</span><ChevronDown size={14} className="text-zinc-600" /></button></div>
      <nav className="mt-7 px-3" aria-label="Main navigation"><p className="mb-2 px-2 text-[9px] font-semibold uppercase tracking-[.2em] text-zinc-600">Workspace</p>{[{ name: "Overview", icon: Gauge }, { name: "Assessments", icon: FolderKanban }].map(({ name, icon: Icon }) => <button key={name} onClick={() => { setSection(name); setMobileNav(false); }} className={`mb-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[12px] transition ${section === name ? "bg-red-500/[0.11] font-medium text-red-300" : "text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-200"}`}><Icon size={15} /><span className="flex-1">{name}</span>{name === "Assessments" && <span className="text-[10px] text-zinc-600">{assessments.length}</span>}</button>)}</nav>
      <div className="mx-5 my-5 border-t border-white/[0.065]" /><div className="px-3"><p className="mb-2 px-2 text-[9px] font-semibold uppercase tracking-[.2em] text-zinc-600">Planned capabilities</p><div className="space-y-1 text-[12px] text-zinc-600"><div className="flex items-center gap-3 rounded-lg px-3 py-2.5"><Radio size={15} /> Discovery</div><div className="flex items-center gap-3 rounded-lg px-3 py-2.5"><ShieldAlert size={15} /> Validation</div><div className="flex items-center gap-3 rounded-lg px-3 py-2.5"><Activity size={15} /> Evidence &amp; response</div></div></div>
      <div className="mt-auto p-3"><div className="rounded-xl border border-white/[0.07] bg-[#121214] p-3.5"><div className="mb-2 flex items-center gap-2 text-[11px] font-medium text-zinc-300"><Shield size={14} className="text-red-400" /> Planning mode</div><p className="text-[10px] leading-relaxed text-zinc-600">Assessment setup is available. Execution tools are not connected yet.</p><div className="mt-3 h-1 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full w-1/4 rounded-full bg-red-500" /></div><p className="mt-2 text-[9px] text-zinc-700">FOUNDATION · PHASE 01</p></div><button className="mt-3 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-[11px] text-zinc-600 hover:bg-white/[0.04] hover:text-zinc-300"><CircleHelp size={14} /> Help &amp; documentation</button></div>
    </aside>

    <div className="min-h-screen md:pl-[250px]">
      <header className="sticky top-0 z-20 flex h-[74px] items-center justify-between border-b border-white/[0.065] bg-[#09090a]/90 px-5 backdrop-blur-xl sm:px-8"><div className="flex items-center gap-3"><button onClick={() => setMobileNav(true)} aria-label="Open navigation" className="rounded-lg p-2 text-zinc-500 hover:bg-white/[0.05] md:hidden"><Menu size={18} /></button><div className="hidden items-center gap-2 text-[11px] text-zinc-600 sm:flex"><span>Workspace</span><ChevronRight size={13} /><span className="text-zinc-300">{section}</span></div><span className="text-sm font-medium text-zinc-300 sm:hidden">{section}</span></div><div className="flex items-center gap-3 sm:gap-5"><div className="hidden items-center gap-2 rounded-full border border-emerald-500/15 bg-emerald-500/[0.05] px-2.5 py-1.5 sm:flex"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /><span className="text-[9px] font-medium uppercase tracking-[.14em] text-emerald-300/80">Local workspace</span></div><button aria-label="Focus search" onClick={() => document.getElementById("assessment-search")?.focus()} className="hidden items-center gap-2 rounded-lg border border-white/[0.08] px-2.5 py-1.5 text-zinc-600 hover:border-white/15 hover:text-zinc-300 sm:flex"><Search size={13} /><span className="text-[10px]">Search</span><kbd className="ml-2 rounded border border-white/[0.08] px-1 py-0.5 text-[9px]"><Command size={9} /></kbd></button><button aria-label="Profile" className="grid h-8 w-8 place-items-center rounded-full border border-red-500/20 bg-red-500/10 text-[10px] font-semibold text-red-300">OP</button></div></header>
      <main className="mx-auto max-w-[1440px] px-5 pb-12 pt-8 sm:px-8 sm:pt-10 lg:px-11">
        <section className="mb-8 flex flex-col justify-between gap-5 sm:flex-row sm:items-end"><div><p className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.19em] text-red-400"><span className="h-px w-5 bg-red-500" /> Controlled security operations</p><h1 className="text-[28px] font-semibold tracking-[-.04em] text-white sm:text-[34px]">{section === "Overview" ? "Assessment workspace" : "Assessments"}</h1><p className="mt-2 max-w-xl text-[12px] leading-relaxed text-zinc-500">Plan authorized testing, define scope, and keep every assessment accountable.</p></div><button onClick={() => setShowModal(true)} className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-red-600 px-4 text-xs font-semibold text-white shadow-lg shadow-red-950/30 transition hover:bg-red-500"><Plus size={15} /> New assessment</button></section>

        <section className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4"><Metric label="All assessments" value={String(assessments.length).padStart(2, "0")} hint="Across your workspace" icon={FolderKanban} /><Metric label="In planning" value={String(assessments.filter((x) => x.status !== "Completed").length).padStart(2, "0")} hint="Drafts and planned work" icon={SlidersHorizontal} accent /><Metric label="Completed" value={String(assessments.filter((x) => x.status === "Completed").length).padStart(2, "0")} hint="Planning records only" icon={FileCheck2} /><Metric label="Execution engine" value="Offline" hint="No network tests can run" icon={SquareTerminal} /></section>

        <section className="mb-7 overflow-hidden rounded-xl border border-red-500/15 bg-[linear-gradient(105deg,rgba(127,29,29,.16),rgba(24,16,17,.25)_38%,rgba(17,17,19,.8))]"><div className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"><div className="flex items-start gap-3.5"><div className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-red-500/20 bg-red-500/[0.08] text-red-400"><LockKeyhole size={16} /></div><div><h2 className="text-[12px] font-semibold text-zinc-200">Scope first. Tests later.</h2><p className="mt-1 text-[11px] leading-relaxed text-zinc-500">This preview organizes authorized assessments. It does not scan, connect to, or test any target.</p></div></div><div className="flex shrink-0 items-center gap-2 text-[9px] font-medium uppercase tracking-[.13em] text-zinc-600"><span className="h-1.5 w-1.5 rounded-full bg-red-500" /> Phase 01 · Foundation</div></div></section>

        <section className="overflow-hidden rounded-xl border border-white/[0.075] bg-[#0e0e10]"><div className="flex flex-col gap-4 border-b border-white/[0.065] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"><div><div className="flex items-center gap-2"><h2 className="text-[13px] font-semibold text-zinc-200">Recent assessments</h2><span className="rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[9px] text-zinc-500">{filtered.length}</span></div><p className="mt-1 text-[10px] text-zinc-600">Your latest assessment plans and records</p></div><div className="flex items-center gap-2"><label className="relative flex min-w-0 flex-1 items-center sm:w-[220px] sm:flex-none"><Search size={14} className="pointer-events-none absolute left-3 text-zinc-600" /><input id="assessment-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search assessments" className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#09090a] pl-9 pr-3 text-[11px] text-zinc-200 outline-none placeholder:text-zinc-700 focus:border-red-500/40" /></label><button aria-label="Filter assessments" className="grid h-9 w-9 place-items-center rounded-lg border border-white/[0.08] text-zinc-500 hover:border-white/15 hover:text-zinc-200"><Filter size={14} /></button><button onClick={() => setSection("Assessments")} className="hidden h-9 items-center gap-1.5 rounded-lg px-2 text-[10px] font-medium text-zinc-500 hover:text-zinc-200 sm:flex">View all <ArrowRight size={12} /></button></div></div>
          <div className="hidden grid-cols-[minmax(220px,1.6fr)_minmax(125px,.8fr)_minmax(115px,.75fr)_minmax(130px,.9fr)_32px] gap-4 border-b border-white/[0.05] px-6 py-2.5 text-[9px] font-medium uppercase tracking-[.15em] text-zinc-700 md:grid"><span>Assessment</span><span>Scope</span><span>Status</span><span>Last updated</span><span /></div>
          {filtered.length ? filtered.map((item) => <div key={item.id} className="relative grid grid-cols-1 gap-3 border-b border-white/[0.045] px-5 py-4 transition hover:bg-white/[0.018] sm:px-6 md:grid-cols-[minmax(220px,1.6fr)_minmax(125px,.8fr)_minmax(115px,.75fr)_minmax(130px,.9fr)_32px] md:items-center md:gap-4"><div className="flex min-w-0 items-center gap-3"><div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/[0.07] bg-white/[0.025] text-zinc-500"><FolderKanban size={15} /></div><div className="min-w-0"><div className="flex items-center gap-2"><span className="truncate text-[12px] font-medium text-zinc-200">{item.name}</span><span className="hidden text-[9px] text-zinc-700 lg:inline">{item.id}</span></div><p className="mt-1 truncate text-[10px] text-zinc-600">{item.objective}</p></div></div><div className="flex items-center gap-2 md:block"><span className="w-16 text-[9px] uppercase tracking-wider text-zinc-700 md:hidden">Scope</span><code className="rounded bg-white/[0.035] px-2 py-1 text-[10px] text-zinc-400">{item.scope}</code></div><div className="flex items-center gap-2 md:block"><span className="w-16 text-[9px] uppercase tracking-wider text-zinc-700 md:hidden">Status</span><StatusPill status={item.status} /></div><div className="flex items-center gap-2 text-[10px] text-zinc-600 md:block"><span className="w-16 text-[9px] uppercase tracking-wider text-zinc-700 md:hidden">Updated</span>{item.updated}</div><button aria-label={`Open ${item.name}`} className="absolute right-8 top-4 grid h-8 w-8 place-items-center rounded-md text-zinc-700 hover:bg-white/[0.05] hover:text-zinc-200 md:static md:justify-self-end"><ChevronRight size={15} /></button></div>) : <div className="px-6 py-14 text-center"><div className="mx-auto mb-3 grid h-10 w-10 place-items-center rounded-full bg-white/[0.04] text-zinc-600"><Search size={16} /></div><p className="text-xs text-zinc-400">No matching assessments</p><p className="mt-1 text-[10px] text-zinc-600">Try another search or create an assessment.</p></div>}
          <div className="flex flex-col gap-2 px-5 py-3.5 text-[9px] text-zinc-700 sm:flex-row sm:items-center sm:justify-between sm:px-6"><span>Demo records · Stored in this page session only</span><span className="flex items-center gap-1.5"><ShieldCheck size={12} className="text-emerald-700" /> Scope acknowledgment required</span></div>
        </section>
        <footer className="mt-8 flex flex-col gap-2 border-t border-white/[0.05] pt-4 text-[9px] uppercase tracking-[.12em] text-zinc-700 sm:flex-row sm:items-center sm:justify-between"><span>redOps · Local-first security workspace</span><span className="flex items-center gap-2"><span className="h-1 w-1 rounded-full bg-emerald-700" /> Frontend preview <span>·</span> No tests executed</span></footer>
      </main>
    </div>
    {showModal && <CreateAssessment onClose={() => setShowModal(false)} onCreate={addAssessment} />}
  </div>;
}
