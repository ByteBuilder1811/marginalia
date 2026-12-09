import { ExternalLink, Play } from "lucide-react";
import { useState } from "react";
import { Empty, Load, Tip, useToast } from "../components/ui";
import { Ring } from "../components/viz";
import { send, useApi } from "../lib/api";
import { dateTime, words } from "../lib/format";

interface Metric { value: number | null; num: number | null; den: number | null }
interface Run {
  id: number; started_at: string; finished_at: string | null; status: string; pipeline_version: string;
  summary: Record<string, Metric>;
  detail: { error?: string; per_scenario?: { slug: string; title: string; company: string; documents: number; failed_documents: number; expected: number; matched: number; misses: string[]; false_positives: string[] }[]; per_rule?: Record<string, { tp: number; fn: number; fp: number }> };
}
interface Scenario { slug: string; title: string; company: string; planted: string[] }
interface Status { langfuse: { configured: boolean }; traces: { id: number; name: string; company_name: string | null; url: string | null; duration_ms: number; created_at: string }[] }

const METRICS: [string, string, string][] = [
  ["finding_precision", "Finding precision", "Share of raised issues that were expected."],
  ["finding_recall", "Finding recall", "Share of planted issues that were raised."],
  ["finding_f1", "Finding F1", "Harmonic mean of precision and recall."],
  ["severity_accuracy", "Severity accuracy", "Matched findings with the labelled severity."],
  ["classification_accuracy", "Document classification", "Readable documents given the right category."],
  ["citation_coverage", "Citation coverage", "Source and calculated claims backed by a citation."],
  ["source_match_rate", "Source-match rate", "Citations whose quoted text is really at the stored position."],
  ["retrieval_recall_at_5", "Retrieval recall@5", "Labelled queries with the right passage in the top five."],
  ["retrieval_mrr", "Retrieval MRR", "Mean reciprocal rank of the right passage."],
];
const pct = (m?: Metric) => (m?.value == null ? "—" : `${(m.value * 100).toFixed(1)}%`);

export default function EvalLab() {
  const toast = useToast();
  const runs = useApi<Run[]>("/eval/runs", (r) => (r.some((x) => x.status === "running") ? 1000 : false));
  const scenarios = useApi<Scenario[]>("/eval/scenarios");
  const status = useApi<Status>("/system/status");
  const [picked, setPicked] = useState<number | null>(null);
  const running = runs.data?.some((r) => r.status === "running");
  const start = () => send("/eval/runs").then(() => { toast("Evaluation started. Results appear when the pipeline finishes."); runs.reload(); }, (e: Error) => toast(e.message, true));
  return (
    <>
      <div className="page-head">
        <div><h1>Evaluation lab</h1><p>The real pipeline is run over eight labelled synthetic scenarios in a throwaway database, with the language model off.</p></div>
        <button className="btn primary" disabled={running} onClick={start}><Play size={14} />{running ? "Running…" : "Run evaluation"}</button>
      </div>
      <div className="notice" style={{ marginBottom: 16 }}>
        <span><strong>Read these as regression checks, not accuracy claims.</strong> The scenarios and the rules were written together, so high scores show the pipeline still behaves as designed. They say nothing about performance on real documents.</span>
      </div>
      <Load q={runs}>{(all) => {
        const done = all.filter((r) => r.status === "complete");
        const run = done.find((r) => r.id === picked) ?? done[0];
        if (!run) return <div className="panel"><Empty title={running ? "First run in progress" : "No evaluation runs yet"}>Metrics appear only after a run has actually completed.</Empty></div>;
        const previous = done[done.indexOf(run) + 1];
        return (
          <>
            <section className="panel rings" style={{ marginBottom: 16 }} aria-label="Headline results">
              {(["finding_precision", "finding_recall", "citation_coverage", "source_match_rate", "retrieval_mrr"] as const).map((k) => {
                const m = run.summary[k];
                return <Ring key={k} value={m?.value} label={METRICS.find((x) => x[0] === k)![1]} detail={m?.num != null ? `${m.num} of ${m.den}` : `${m?.den ?? 0} queries`} />;
              })}
            </section>
            <div className="two">
              <section className="panel">
                <header><h2>Measured metrics</h2><span className="meta">Run #{run.id} · {dateTime(run.started_at)} · pipeline {run.pipeline_version}</span></header>
                <div className="scroll-x"><table>
                  <thead><tr><th>Metric</th><th className="r">Result</th><th className="r">Count</th><th className="r">vs previous</th><th>History (oldest → newest)</th></tr></thead>
                  <tbody>{METRICS.map(([key, label, help]) => {
                    const m = run.summary[key];
                    const before = previous?.summary[key]?.value;
                    const delta = before != null && m?.value != null ? (m.value - before) * 100 : null;
                    const series = [...done].reverse().map((r) => r.summary[key]?.value ?? 0);
                    return (
                      <tr key={key}>
                        <td><Tip text={help}>{label}</Tip></td><td className="r num">{pct(m)}</td>
                        <td className="r num meta">{m?.num != null ? `${m.num}/${m.den}` : m?.den ? `n=${m.den}` : "—"}</td>
                        <td className={`r num meta nowrap ${delta && delta < 0 ? "t-critical" : ""}`}>{delta === null ? "first run" : delta === 0 ? "no change" : `${delta > 0 ? "▲ +" : "▼ "}${delta.toFixed(1)} pt`}</td>
                        <td><svg width="120" height="22" role="img" aria-label={`${label} across ${series.length} runs`}>
                          {series.map((v, i) => <rect key={i} x={i * 6} y={21 - v * 20} width="4" height={Math.max(v * 20, 1)} fill="var(--accent)" />)}
                        </svg></td>
                      </tr>
                    );
                  })}</tbody>
                </table></div>
              </section>
              <div className="stack">
                <section className="panel">
                  <header><h2>Run history</h2></header>
                  <ul className="list" style={{ maxHeight: 180, overflow: "auto" }}>{all.map((r) => (
                    <li key={r.id}><button className="item" aria-current={r.id === run.id} disabled={r.status !== "complete"} onClick={() => setPicked(r.id)}>
                      <span className="num">#{r.id}</span><span className="grow meta">{dateTime(r.started_at)}</span>
                      <span className="meta">{r.status === "complete" ? `F1 ${pct(r.summary.finding_f1)}` : words(r.status)}{r.id === run.id && " · shown"}</span>
                    </button></li>))}</ul>
                </section>
                <section className="panel">
                  <header><h2>By rule</h2></header>
                  <table><thead><tr><th>Rule</th><th className="r">Found</th><th className="r">Missed</th><th className="r">False alarms</th></tr></thead>
                    <tbody>{Object.entries(run.detail.per_rule ?? {}).sort().map(([rule, s]) => <tr key={rule}><td className="num">{rule}</td><td className="r num">{s.tp}</td><td className="r num">{s.fn}</td><td className="r num">{s.fp}</td></tr>)}</tbody>
                  </table>
                </section>
              </div>
            </div>
            <section className="panel" style={{ marginBottom: 16 }}>
              <header><h2>Test scenarios</h2></header>
              <div className="scroll-x"><table>
                <thead><tr><th>Scenario</th><th>Planted issues</th><th className="r">Documents</th><th className="r">Expected found</th><th>Misses and false alarms</th></tr></thead>
                <tbody>{run.detail.per_scenario?.map((c) => (
                  <tr key={c.slug}>
                    <td><strong>{c.title}</strong><div className="meta">{c.company}</div></td>
                    <td className="meta">{scenarios.data?.find((s) => s.slug === c.slug)?.planted.join(" · ")}</td>
                    <td className="r num">{c.documents}{c.failed_documents > 0 && <div className="meta">{c.failed_documents} unreadable</div>}</td>
                    <td className="r num">{c.matched}/{c.expected}</td>
                    <td className="meta">{[...c.misses.map((m) => `Missed ${m}`), ...c.false_positives.map((m) => `False alarm ${m}`)].join(" · ") || "None"}</td>
                  </tr>))}</tbody>
              </table></div>
            </section>
          </>
        );
      }}</Load>
      <Load q={status}>{(s) => (
        <section className="panel">
          <header><h2>Pipeline traces</h2><span className="meta">{s.langfuse.configured ? "Langfuse configured" : "Langfuse not configured: set LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY. Local timings are shown."}</span></header>
          {!s.traces.length ? <Empty title="No traces yet" /> : <div className="scroll-x"><table>
            <thead><tr><th>Step</th><th>Case</th><th className="r">Duration</th><th>When</th><th>Langfuse</th></tr></thead>
            <tbody>{s.traces.map((t) => <tr key={t.id}><td className="num">{t.name}</td><td>{t.company_name ?? "Evaluation"}</td><td className="r num">{t.duration_ms} ms</td><td className="meta">{dateTime(t.created_at)}</td>
              <td>{t.url ? <a href={t.url} target="_blank" rel="noreferrer">Open trace <ExternalLink size={11} /></a> : <span className="meta">Local only</span>}</td></tr>)}</tbody>
          </table></div>}
        </section>
      )}</Load>
    </>
  );
}
