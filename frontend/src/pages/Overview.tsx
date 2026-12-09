import { ArrowDownRight, ArrowRight, ArrowUpRight, Minus } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Constellation, EvidenceScale } from "../components/viz";
import { AuditList } from "../components/Trail";
import { Empty, Load, RiskBadge, SeverityMark, StatusBadge } from "../components/ui";
import { useApi } from "../lib/api";
import { compactGbp, dateTime, words } from "../lib/format";
import type { App, Audit, Finding, Severity } from "../lib/types";

interface Data {
  window: number; as_of: string; pending_reviews: number; critical_open: number; active: App[];
  kpis: { key: string; label: string; value: number | null; previous: number | null }[];
  weeks: { week_ending: string; submitted: number; decided: number }[];
  severity: { severity: Severity; open: number; reviewed: number }[];
  risk: { band: string; count: number }[];
  attention: { id: number; application_id: string; severity: Severity; title: string; company_name: string; outcome: string; explanation: string; claims: Finding["claims"] }[];
  activity: Audit[];
}

function Delta({ value, previous, days }: { value: number | null; previous: number | null; days: number }) {
  if (value === null || previous === null) return <span className="meta">No comparison for the prior {days} days</span>;
  const diff = Math.round((value - previous) * 10) / 10;
  const Icon = diff > 0 ? ArrowUpRight : diff < 0 ? ArrowDownRight : Minus;
  return <span className="meta row" style={{ gap: 3 }}><Icon size={12} />{diff > 0 ? "+" : ""}{diff} vs prior {days} days ({previous})</span>;
}

function WeekChart({ weeks }: { weeks: Data["weeks"] }) {
  const max = Math.max(1, ...weeks.flatMap((w) => [w.submitted, w.decided]));
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = 150, step = W / weeks.length, bar = Math.min(18, step / 3);
  const short = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const w = hover === null ? null : weeks[hover];
  return (
    <div className="pad">
      <div className="row between">
        <div className="legend meta"><span><i className="swatch" />Received</span><span><i className="swatch alt" />Decided</span></div>
        <span className="meta num" aria-live="polite">{w ? `Week to ${short(w.week_ending)}: ${w.submitted} received, ${w.decided} decided` : "Hover a week for values"}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H + 18}`} width="100%" role="img" aria-label={`Applications received and decided per week over ${weeks.length} weeks`} onMouseLeave={() => setHover(null)}>
        <defs><pattern id="hatch" width="4" height="4" patternTransform="rotate(45)" patternUnits="userSpaceOnUse"><rect width="2" height="4" fill="var(--ink-3)" /></pattern></defs>
        {[0, 0.5, 1].map((t) => <g key={t}><line x1="0" x2={W} y1={H - t * (H - 12)} y2={H - t * (H - 12)} stroke="var(--rule)" /><text x="0" y={H - t * (H - 12) - 3} fontSize="12" fill="var(--ink-3)" fontFamily="var(--mono)">{Math.round(max * t * 10) / 10}</text></g>)}
        {weeks.map((wk, i) => {
          const x = i * step + step / 2;
          const h = (n: number) => (n / max) * (H - 12);
          return (
            <g key={wk.week_ending} onMouseEnter={() => setHover(i)}>
              <rect x={i * step} y="0" width={step} height={H} fill={hover === i ? "var(--wash)" : "transparent"} opacity="0.6" />
              <rect x={x - bar - 1} y={H - h(wk.submitted)} width={bar} height={h(wk.submitted)} fill="var(--accent)" />
              <rect x={x + 1} y={H - h(wk.decided)} width={bar} height={h(wk.decided)} fill="url(#hatch)" />
              {(weeks.length <= 6 || i % 2 === 0) && <text x={x} y={H + 14} textAnchor="middle" fontSize="12" fill="var(--ink-3)">{short(wk.week_ending)}</text>}
            </g>
          );
        })}
      </svg>
      <table className="sr"><caption>Weekly volumes</caption><tbody>{weeks.map((x) => <tr key={x.week_ending}><th>{x.week_ending}</th><td>{x.submitted}</td><td>{x.decided}</td></tr>)}</tbody></table>
    </div>
  );
}

export default function Overview() {
  const [days, setDays] = useState(30);
  const q = useApi<Data>(`/overview?window=${days}`);
  const navigate = useNavigate();
  return (
    <>
      <div className="page-head">
        <div><h1>Investigation overview</h1></div>
        <div className="row">
          <div className="seg" role="group" aria-label="Time window">{[7, 30, 90].map((n) => <button key={n} aria-pressed={days === n} onClick={() => setDays(n)}>{n} days</button>)}</div>
        </div>
      </div>
      <Load q={q}>{(d) => (
        <>
          {(() => {
            const top = d.attention[0];
            const cases = new Set(d.active.filter((x) => x.findings_open).map((x) => x.id)).size;
            return (
              <section className="brief" aria-label="Briefing">
                <div>
                  <p className="meta">Briefing · as of {dateTime(d.as_of)}</p>
                  <p className="headline">
                    {d.critical_open ? <><em>{d.critical_open} critical {d.critical_open === 1 ? "conflict" : "conflicts"}</em> and {d.pending_reviews - d.critical_open} other findings are waiting across {cases} cases.</>
                      : d.pending_reviews ? <>{d.pending_reviews} findings are waiting across {cases} cases. Nothing critical.</> : <>The desk is clear. Every finding has a decision.</>}
                  </p>
                  <div className="stats">
                    <div><div className="figure t-critical">{d.critical_open}</div><div className="meta">critical open</div></div>
                    <div><div className="figure">{d.pending_reviews}</div><div className="meta">awaiting review</div></div>
                    <div><div className="figure">{d.active.length}</div><div className="meta">active cases</div></div>
                  </div>
                  <div className="row" style={{ marginTop: 26 }}>
                    <Link className="btn primary" to="/review">Start reviewing<ArrowRight size={14} /></Link>
                    <Link className="btn" to="/intake">New application</Link>
                  </div>
                </div>
                <div className="stack" style={{ gap: 14 }}>
                  {top ? <>
                    <div className="row between"><span className="meta">Top of the pile · {top.company_name}</span><SeverityMark level={top.severity} /></div>
                    <h2 style={{ font: "400 24px/1.2 var(--serif)" }}>{top.title}</h2>
                    <EvidenceScale claims={top.claims} onCite={(c) => navigate(`/applications/${top.application_id}?finding=${top.id}&cite=${c.id}`)} />
                    <p className="muted">{top.explanation} <strong>Not yet reviewed.</strong></p>
                    <Link to={`/applications/${top.application_id}/board?finding=${top.id}`}>Follow the evidence trail →</Link>
                  </> : <Empty title="Nothing is waiting">Every finding has been reviewed.</Empty>}
                </div>
              </section>
            );
          })()}
          <div className="two">
            <section className="panel">
              <header><h2>Portfolio under investigation</h2><span className="meta">{d.active.length} active · select a case</span></header>
              {d.active.length ? <Constellation apps={d.active} /> : <Empty title="No active applications" />}
            </section>
            <section className="panel">
              <header><h2>Case flow</h2><span className="meta">Last {Math.max(Math.floor(days / 7), 4)} weeks</span></header>
              <WeekChart weeks={d.weeks} />
              <div className="kpis">{d.kpis.map((k) => (
                <div key={k.key}><div className="meta">{k.label} · {days} days</div><div className="figure" style={{ fontSize: 34, margin: "4px 0" }}>{k.value ?? "—"}</div><Delta value={k.value} previous={k.previous} days={days} /></div>
              ))}</div>
            </section>
          </div>
          {d.attention.length > 1 && (
            <section className="panel" style={{ marginBottom: 16 }}>
              <header><h2>Next in line</h2><Link to="/review" className="meta">Open review queue</Link></header>
              <ul className="list">{d.attention.slice(1).map((f) => (
                <li key={f.id}><Link className="item" to={`/applications/${f.application_id}?finding=${f.id}`}>
                  <span style={{ width: 90, flex: "none" }}><SeverityMark level={f.severity} /></span>
                  <span className="grow"><strong>{f.title}</strong><span className="meta" style={{ display: "block" }}>{f.company_name}</span></span>
                  <ArrowRight size={14} />
                </Link></li>))}</ul>
            </section>
          )}
          <div className="two">
            <section className="panel">
              <header><h2>Investigations in progress</h2><Link className="meta" to="/applications">All investigations</Link></header>
              {!d.active.length ? <Empty title="No active applications" /> : <ul className="list">{d.active.map((a) => {
                const total = a.findings_open + a.findings_reviewed;
                return (
                  <li key={a.id}><Link className="item" to={`/applications/${a.id}`} style={{ flexWrap: "wrap" }}>
                    <span className="grow" style={{ minWidth: 170 }}><strong>{a.company_name}</strong><span className="meta" style={{ display: "block" }}><span className="num">{a.id} · {compactGbp(a.requested_amount)}</span></span></span>
                    <span style={{ width: 150 }}><StatusBadge status={a.status} /><br /><RiskBadge band={a.risk_band} /></span>
                    <span style={{ width: 130 }}>
                      <span className="meta num">{total ? `${a.findings_reviewed}/${total} reviewed` : "No issues raised"}</span>
                      <span className="bar"><i style={{ width: `${total ? (a.findings_reviewed / total) * 100 : 0}%` }} /></span>
                    </span>
                  </Link></li>
                );
              })}</ul>}
            </section>
            <div className="stack" style={{ gap: 16 }}>
              <section className="panel">
                <header><h2>Findings by severity</h2><span className="meta">All current cases</span></header>
                <div className="pad stack">
                  {d.severity.map((s) => {
                    const max = Math.max(...d.severity.map((x) => x.open + x.reviewed));
                    return (
                      <Link key={s.severity} to={`/review?severity=${s.severity}`} className="row" style={{ flexWrap: "nowrap", color: "inherit", textDecoration: "none" }}>
                        <span style={{ width: 84 }}><SeverityMark level={s.severity} /></span>
                        <span className="grow bar" style={{ height: 10, background: "none" }}>
                          <i style={{ width: `${(s.open / max) * 100}%` }} />
                          <i style={{ width: `${(s.reviewed / max) * 100}%`, background: "repeating-linear-gradient(45deg,var(--ink-3) 0 2px,transparent 2px 4px)" }} />
                        </span>
                        <span className="meta num" style={{ width: 112, textAlign: "right", whiteSpace: "nowrap" }}>{s.open} open · {s.reviewed} done</span>
                      </Link>
                    );
                  })}
                  <div className="meta">Risk bands of active cases: {d.risk.filter((r) => r.count).map((r) => `${words(r.band)} ${r.count}`).join(" · ")}</div>
                </div>
              </section>
              <section className="panel">
                <header><h2>Recent activity</h2></header>
                <div style={{ maxHeight: 360, overflow: "auto" }}><AuditList items={d.activity} showCompany /></div>
              </section>
            </div>
          </div>
          <p className="meta">Synthetic demonstration data. Decision history includes generated records without documents, used only for volume and turnaround.</p>
        </>
      )}</Load>
    </>
  );
}
