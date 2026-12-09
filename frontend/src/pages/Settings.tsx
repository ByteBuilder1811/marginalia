import { CheckCircle2, CircleSlash } from "lucide-react";
import { FormEvent, useState } from "react";
import { Load, Modal, useToast } from "../components/ui";
import { send, useApi } from "../lib/api";
import { words } from "../lib/format";
import { useAuth } from "../lib/auth";

interface Status {
  public_demo: boolean; pipeline_version: string; python: string; db: { file: string; size_bytes: number }; counts: Record<string, number>;
  documents: { status: string; n: number }[]; llm: { configured: boolean; enabled: boolean; model: string | null };
  langfuse: { configured: boolean }; stage_delay_ms: number;
}
const LABELS: Record<string, string> = {
  revenue_warn_pct: "Turnover gap that raises a finding (%)", revenue_critical_pct: "Turnover gap treated as critical (%)",
  staleness_months: "Accounts considered stale after (months)", min_bank_months: "Minimum months of bank statements",
  credits_ratio_min: "Minimum bank credits ÷ turnover", leverage_max: "Maximum liabilities ÷ turnover",
  request_to_revenue_max: "Maximum request ÷ turnover", returned_items_max: "Returned items tolerated",
};

function Form({ initial, defaults, locked, lockWhy }: { initial: Record<string, number>; defaults: Record<string, number>; locked?: boolean; lockWhy?: string }) {
  const toast = useToast();
  const [values, set] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(initial).map(([k, v]) => [k, String(v)])));
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = (e: FormEvent) => {
    e.preventDefault();
    send("/settings", Object.fromEntries(Object.entries(values).map(([k, v]) => [k, Number(v)])), "PUT")
      .then(() => setAsk(true), (err: Error) => toast(err.message, true));
  };
  const rerun = () => {
    setBusy(true);
    send<{ rechecked: number }>("/settings/rerun-all").then(
      (r) => { toast(`Checks re-run on ${r.rechecked} open cases.`); setAsk(false); setBusy(false); },
      (err: Error) => { toast(err.message, true); setBusy(false); });
  };
  return (
    <form className="pad stack" onSubmit={save}>
      {Object.keys(LABELS).map((k) => (
        <label key={k} className="row between" style={{ flexWrap: "nowrap" }}>
          <span>{LABELS[k]}</span>
          <input className="input num" style={{ width: 96 }} type="number" step="any" min={0} required value={values[k]} onChange={(e) => set({ ...values, [k]: e.target.value })} />
        </label>
      ))}
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <button type="button" className="btn" onClick={() => set(Object.fromEntries(Object.entries(defaults).map(([k, v]) => [k, String(v)])))}>Restore defaults</button>
        <button className="btn primary" disabled={locked}>{locked ? (lockWhy ?? "Locked") : "Save thresholds"}</button>
      </div>
      {ask && (
        <Modal title="Thresholds saved" onClose={() => setAsk(false)}>
          <div className="pad stack">
            <p>Re-run checks on open cases now? A finding whose evidence or severity changes returns to Unreviewed; unchanged decisions are kept.</p>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="btn" onClick={() => setAsk(false)}>Later</button>
              <button type="button" className="btn primary" disabled={busy} onClick={rerun}>{busy ? "Re-running…" : "Re-run checks"}</button>
            </div>
          </div>
        </Modal>
      )}
    </form>
  );
}

export default function Settings() {
  const { can, me } = useAuth();
  const status = useApi<Status>("/system/status");
  const settings = useApi<{ thresholds: Record<string, number>; defaults: Record<string, number> }>("/settings");
  const flag = (on: boolean, yes: string, no: string) => <span className={`badge ${on ? "t-verified" : ""}`}>{on ? <CheckCircle2 size={13} /> : <CircleSlash size={13} />}{on ? yes : no}</span>;
  return (
    <>
      <div className="page-head"><div><h1>Settings and system status</h1><p>Keys are read from environment variables and are never sent to the browser.</p></div></div>
      <ol className="flow" aria-label="How a case moves through the system">
        {["Documents", "Extraction", "BM25 index", "Rule checks", "Human review"].map((n, i) => <li key={n} style={{ ["--i" as string]: i }}>{n}</li>)}
      </ol>
      <div className="two">
        <section className="panel">
          <header><h2>Check thresholds</h2></header>
          <Load q={settings}>{(s) => <Form initial={s.thresholds} defaults={s.defaults} locked={status.data?.public_demo || !can("settings")} lockWhy={status.data?.public_demo ? "Locked in public demo" : "Administrators only"} />}</Load>
        </section>
        <Load q={status}>{(s) => {
          const rows: [string, React.ReactNode, string][] = [
            ["Deterministic pipeline", flag(true, `Version ${s.pipeline_version}`, ""), "Parsing, extraction, checks and BM25 retrieval run locally."],
            ["Language model", flag(s.llm.enabled, `Enabled: ${s.llm.model}`, s.llm.configured ? "Key present, not enabled" : "Not configured"), "ANTHROPIC_API_KEY, CT_LLM_ENABLED=1, CT_LLM_MODEL. Needs the anthropic package."],
            ["Langfuse tracing", flag(s.langfuse.configured, "Configured", "Not configured"), "LANGFUSE_PUBLIC_KEY, LANGFUSE_SECRET_KEY, LANGFUSE_HOST. Needs the langfuse package."],
            ["Database", <span className="num">{s.db.file} · {Math.round(s.db.size_bytes / 1024)} KB</span>, "CT_DB_PATH"],
            ["Document processing", <span className="num">{s.documents.map((d) => `${d.n} ${d.status}`).join(" · ") || "none"}</span>, `A ${s.stage_delay_ms} ms pause is added per stage so progress is visible (CT_STAGE_DELAY_MS).`],
            ["Records", <span className="num">{Object.entries(s.counts).map(([k, v]) => `${v} ${k}`).join(" · ")}</span>, `Python ${s.python}`],
            ["Access control", flag(!!me?.auth_required, s.public_demo ? "Roles, demo personas" : "Roles, password sign-in", "None"), s.public_demo
              ? "Visitors choose a fictional persona; there are no passwords. Uploads, new applications and settings are refused; review decisions are visible to everyone."
              : me?.auth_required ? "Signed-in roles (analyst, reviewer, administrator) are enforced by the API. Passwords are hashed; sessions end after 12 hours."
              : "Sign-in is off (private, single-user). Do not expose it to a network or load real customer data. Set CT_AUTH=1 and CT_USER_PASSWORD to turn it on."],
          ];
          return (
            <section className="panel">
              <header><h2>System status</h2><button className="btn sm" onClick={status.reload}>Refresh</button></header>
              <ul className="list">{rows.map(([name, value, note]) => (
                <li key={name} className="pad"><div className="row between"><strong>{words(name)}</strong>{value}</div><p className="meta">{note}</p></li>
              ))}</ul>
            </section>
          );
        }}</Load>
      </div>
    </>
  );
}
