import { ArrowDown, ArrowUp } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Empty, Load, RiskBadge, StatusBadge } from "../components/ui";
import { useApi } from "../lib/api";
import { date, gbp, PRODUCT, words } from "../lib/format";
import type { App } from "../lib/types";

const PAGE = 12;
const RISK: Record<string, number> = { high: 4, elevated: 3, moderate: 2, low: 1, unassessed: 0 };
type Key = "company_name" | "requested_amount" | "findings_open" | "risk_band" | "created_at";

export default function Applications() {
  const q = useApi<App[]>("/applications");
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [sort, setSort] = useState<{ key: Key; dir: 1 | -1 }>({ key: "created_at", dir: -1 });
  const get = (k: string) => params.get(k) ?? "";
  const history = get("history") === "1";
  const page = Number(params.get("page") ?? 1);
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); v ? p.set(k, v) : p.delete(k); if (k !== "page") p.delete("page"); setParams(p, { replace: true }); };
  const head = (key: Key, label: string, right?: boolean) => (
    <th className={right ? "r" : ""} aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button onClick={() => setSort({ key, dir: sort.key === key ? (-sort.dir as 1 | -1) : 1 })}>{label}{sort.key === key && (sort.dir === 1 ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}</button>
    </th>
  );
  return (
    <>
      <div className="page-head"><div><h1>Investigations</h1><p>Every application, with its evidence status and open findings.</p></div><Link className="btn primary" to="/intake">New application</Link></div>
      <Load q={q}>{(all) => {
        const base = all.filter((a) => history || !a.is_history);
        const items = base.filter((a) => (!get("status") || a.status === get("status")) && (!get("risk") || a.risk_band === get("risk"))
          && `${a.company_name} ${a.id} ${a.analyst}`.toLowerCase().includes(get("q").toLowerCase()))
          .sort((a, b) => {
            const v = (x: App) => (sort.key === "risk_band" ? RISK[x.risk_band] : x[sort.key]);
            return (v(a) < v(b) ? -1 : v(a) > v(b) ? 1 : 0) * sort.dir;
          });
        const pages = Math.max(1, Math.ceil(items.length / PAGE));
        const current = Math.min(page, pages);
        const spotlight = all.filter((a) => !a.is_history && a.findings_open > 0)
          .sort((a, b) => b.critical_open - a.critical_open || RISK[b.risk_band] - RISK[a.risk_band] || b.findings_open - a.findings_open).slice(0, 3);
        return (
          <>
          <div className="casecards">
            {spotlight.map((a) => (
              <Link key={a.id} to={`/applications/${a.id}/board`} className={`casecard ${a.critical_open ? "hot" : ""}`}>
                <span className="meta num">{a.id} · {PRODUCT[a.product]}</span>
                <h2>{a.company_name}</h2>
                <div className="casecard-n"><strong>{a.findings_open}</strong><span>open finding{a.findings_open === 1 ? "" : "s"}{a.critical_open > 0 && `, ${a.critical_open} critical`}</span></div>
                <div className="pips" role="img" aria-label={`${a.docs_complete} of ${a.docs_total} documents read`}>
                  {Array.from({ length: a.docs_total }, (_, i) => <i key={i} className={i < a.docs_complete ? "on" : ""} />)}
                </div>
                <span className="row between"><RiskBadge band={a.risk_band} /><span className="num">{gbp(a.requested_amount)}</span></span>
              </Link>
            ))}
          </div>
          <div className="panel">
            <header>
              <div className="row">
                <input className="input" aria-label="Search" placeholder="Search company, ID or analyst" value={get("q")} onChange={(e) => set("q", e.target.value)} />
                <select className="input" aria-label="Status" value={get("status")} onChange={(e) => set("status", e.target.value)}><option value="">All statuses</option>{[...new Set(base.map((a) => a.status))].map((s) => <option key={s} value={s}>{words(s)}</option>)}</select>
                <select className="input" aria-label="Risk" value={get("risk")} onChange={(e) => set("risk", e.target.value)}><option value="">All risk bands</option>{Object.keys(RISK).map((s) => <option key={s} value={s}>{words(s)}</option>)}</select>
              </div>
              <label className="row meta"><input type="checkbox" checked={history} onChange={(e) => set("history", e.target.checked ? "1" : "")} />Show historical records (no documents)</label>
            </header>
            {!items.length ? <Empty title="No applications match" action={<button className="btn" onClick={() => setParams({})}>Clear filters</button>} /> : (
              <div className="scroll-x"><table className="stack-sm">
                <thead><tr>{head("company_name", "Company")}<th>Product</th>{head("requested_amount", "Requested", true)}<th>Status</th>{head("risk_band", "Risk")}<th className="r">Documents</th>{head("findings_open", "Open findings", true)}{head("created_at", "Opened")}</tr></thead>
                <tbody>{items.slice((current - 1) * PAGE, current * PAGE).map((a) => (
                  <tr key={a.id} tabIndex={a.is_history ? undefined : 0} onClick={() => !a.is_history && navigate(`/applications/${a.id}`)} onKeyDown={(e) => e.key === "Enter" && !a.is_history && navigate(`/applications/${a.id}`)}>
                    <td><strong>{a.company_name}</strong><div className="meta num">{a.id} · {a.analyst}{a.is_history ? " · historical record" : ""}</div></td>
                    <td>{PRODUCT[a.product]}</td><td className="r num" data-l="Requested">{gbp(a.requested_amount)}</td><td><StatusBadge status={a.status} /></td><td><RiskBadge band={a.risk_band} /></td>
                    <td className="r num" data-l="Documents">{a.is_history ? "—" : `${a.docs_complete}/${a.docs_total}`}{a.docs_failed > 0 && <div className="meta t-critical">{a.docs_failed} failed</div>}</td>
                    <td className="r num" data-l="Open findings">{a.is_history ? "—" : a.findings_open}{a.critical_open > 0 && <div className="meta t-critical">{a.critical_open} critical</div>}</td>
                    <td className="meta" data-l="Opened">{date(a.created_at)}</td>
                  </tr>))}</tbody>
              </table></div>
            )}
            <div className="row between pad" style={{ borderTop: "1px solid var(--rule)" }}>
              <span className="meta num">{items.length} results · page {current} of {pages}</span>
              <div className="row">
                <button className="btn sm" disabled={current <= 1} onClick={() => set("page", String(current - 1))}>Previous</button>
                <button className="btn sm" disabled={current >= pages} onClick={() => set("page", String(current + 1))}>Next</button>
              </div>
            </div>
          </div>
          </>
        );
      }}</Load>
    </>
  );
}
