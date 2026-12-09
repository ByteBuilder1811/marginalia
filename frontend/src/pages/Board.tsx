import { ArrowRight, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Empty, Load, ReviewBadge, SeverityMark } from "../components/ui";
import { useApi } from "../lib/api";
import { CATEGORY } from "../lib/format";
import type { AppDetail, Citation, DocPages, Finding } from "../lib/types";
import { CaseHeader } from "./Workspace";

/** A torn-out piece of the source page around the cited span, using the stored offsets. */
function Scrap({ appId, cite, value, n, state, onFocus }: { appId: string; cite: Citation; value: string | null; n: number; state: string; onFocus: () => void }) {
  const doc = useApi<DocPages>(`/documents/${cite.document_id}`);
  const text = doc.data?.pages.find((p) => p.page_no === cite.page_no)?.text;
  let body = <p className="meta">{doc.error ?? "Opening the document…"}</p>;
  if (text) {
    const before = text.slice(0, cite.char_start).split("\n").slice(-4).join("\n");
    const after = text.slice(cite.char_end).split("\n").slice(0, 3).join("\n");
    body = <p className="scrap-text">{before}<mark data-pin={n}>{text.slice(cite.char_start, cite.char_end)}</mark>{after}</p>;
  }
  return (
    <article className={`scrap ${state}`} style={{ ["--i" as string]: n }} onMouseEnter={onFocus}>
      <header><span className="scrap-n">{n + 1}</span><span>{CATEGORY[cite.category]}</span></header>
      {value && <div className="scrap-value">{value}</div>}
      {body}
      <Link to={`/applications/${appId}?cite=${cite.id}`} className="scrap-src">{cite.filename} · p.{cite.page_no}</Link>
    </article>
  );
}

function Stage({ finding, appId, auto = false, onDone }: { finding: Finding; appId: string; auto?: boolean; onDone?: () => void }) {
  const sources = finding.claims.filter((c) => c.kind === "source_fact" && c.citations[0]);
  const shown = (sources.length ? sources : finding.claims.filter((c) => c.citations[0])).slice(0, 4);
  const calc = finding.claims.find((c) => c.kind === "calculated_fact");
  const stage = useRef<HTMLDivElement>(null);
  const [threads, setThreads] = useState<string[]>([]);
  const [step, setStep] = useState<number | null>(null); // null = everything lit
  const [playing, setPlaying] = useState(auto);

  useEffect(() => {
    let last = "";
    const draw = () => {
      const root = stage.current;
      const target = root?.querySelector(".verdict");
      if (!root || !target) return;
      const o = root.getBoundingClientRect(), t = target.getBoundingClientRect();
      const next = [...root.querySelectorAll(".scrap")].map((s, i, all) => {
        const r = s.getBoundingClientRect();
        const x1 = r.left + r.width / 2 - o.left, y1 = r.bottom - o.top;
        const x2 = t.left - o.left + (t.width * (i + 1)) / (all.length + 1), y2 = t.top - o.top;
        const mid = (y1 + y2) / 2;
        return `M${x1},${y1} C${x1},${mid + 20} ${x2},${mid - 20} ${x2},${y2}`;
      });
      if (next.join() !== last) { last = next.join(); setThreads(next); }
    };
    draw();
    const tick = setInterval(draw, 200);
    return () => clearInterval(tick);
  }, [finding.id]);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      if (step === null) setStep(0);
      else if (step < shown.length) setStep(step + 1);
      else { setStep(null); setPlaying(false); onDone?.(); }
    }, step === null ? (auto ? 900 : 0) : step === shown.length ? 3500 : 1800);
    return () => clearTimeout(timer);
  }, [playing, step, shown.length]);

  const state = (i: number) => (step === null ? "" : step === i ? "lit" : step === shown.length ? "" : "dim");
  if (!shown.length) return <Empty title="Nothing to pin up" action={<Link className="btn" to={`/applications/${appId}?finding=${finding.id}`}>Open in workspace</Link>}>This finding has no cited passage, usually because a document is missing.</Empty>;
  return (
    <div className="stage" ref={stage}>
      <button className="btn walk" onClick={() => { setStep(null); setPlaying(!playing); }}>
        {playing ? <Pause size={14} /> : <Play size={14} />}{playing ? "Stop" : "Walk me through it"}
      </button>
      <svg className="threads" aria-hidden="true">
        {threads.map((d, i) => <g key={i} className={state(i)}><path className="base" d={d} /><path className="pulse" d={d} pathLength={100} /></g>)}
      </svg>
      <div className="scraps" onMouseLeave={() => !playing && setStep(null)}>
        {shown.map((c, i) => <Scrap key={c.id} appId={appId} n={i} cite={c.citations[0]} value={c.value} state={state(i)} onFocus={() => !playing && setStep(i)} />)}
      </div>
      <section className={`verdict ${step === shown.length ? "lit" : ""}`} aria-label="What the checks found">
        <div className="row between"><SeverityMark level={finding.severity} outcome={finding.outcome} /><ReviewBadge state={finding.review_state} /></div>
        <h2>{finding.title}</h2>
        {calc?.formula && <p className="num formula">{calc.formula}</p>}
        <p>{finding.explanation}</p>
        <p className="meta">{finding.review_state === "unreviewed" ? "Machine finding. No person has reviewed it yet." : "A reviewer has recorded a decision on this."}</p>
        <Link className="btn primary" to={`/applications/${appId}?finding=${finding.id}`}>Examine and decide <ArrowRight size={14} /></Link>
      </section>
    </div>
  );
}

/** Full-screen run through every issue on a case, for showing it to a room. */
function Present({ detail, issues, onClose }: { detail: AppDetail; issues: Finding[]; onClose: () => void }) {
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDialogElement>(null);
  const go = (n: number) => setAt(Math.max(0, Math.min(issues.length - 1, n)));
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.showModal();
    return () => before?.focus();
  }, []);
  return (
    <dialog className="present" ref={box} onClose={onClose} aria-label={`Presentation of ${detail.app.company_name}`}
      onKeyDown={(e) => { if (e.key === "ArrowRight") go(at + 1); if (e.key === "ArrowLeft") go(at - 1); }}>
      <header>
        <div><strong>{detail.app.company_name}</strong><span>Finding {at + 1} of {issues.length} · synthetic data</span></div>
        <div className="row">
          <button className="btn" disabled={at === 0} onClick={() => go(at - 1)}>Previous</button>
          <button className="btn" disabled={at === issues.length - 1} onClick={() => go(at + 1)}>Next</button>
          <button className="btn" autoFocus onClick={onClose}>Close (Esc)</button>
        </div>
      </header>
      <Stage key={issues[at].id} finding={issues[at]} appId={detail.app.id} auto onDone={() => go(at + 1)} />
    </dialog>
  );
}

export default function Board() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const [presenting, setPresenting] = useState(false);
  const detail = useApi<AppDetail>(`/applications/${id}`);
  const findings = useApi<Finding[]>(`/applications/${id}/findings`);
  return (
    <Load q={detail}>{(d) => (
      <>
        <CaseHeader detail={d} current="board" />
        <Load q={findings}>{(list) => {
          const issues = list.filter((f) => f.outcome !== "supported");
          const selected = issues.find((f) => f.id === Number(params.get("finding"))) ?? issues[0];
          if (!selected) return <Empty title="No issues to put on the board">Every check that ran found the sources in agreement.</Empty>;
          return (
            <>
              <button className="btn primary" style={{ marginBottom: 10 }} onClick={() => setPresenting(true)}><Play size={14} />Present this case</button>
              {presenting && <Present detail={d} issues={issues} onClose={() => setPresenting(false)} />}
              <div className="picker" role="group" aria-label="Choose a finding">
                {issues.map((f) => (
                  <button key={f.id} aria-pressed={f.id === selected.id} onClick={() => setParams({ finding: String(f.id) }, { replace: true })}>
                    <SeverityMark level={f.severity} outcome={f.outcome} /><span>{f.title}</span>
                  </button>
                ))}
              </div>
              <Stage key={selected.id} finding={selected} appId={d.app.id} />
            </>
          );
        }}</Load>
      </>
    )}</Load>
  );
}
