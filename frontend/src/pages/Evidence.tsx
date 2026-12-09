import { Search } from "lucide-react";
import { FormEvent, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CheckStatus, Empty, KIND_LABEL, KindTag, Load, Modal, ReviewBadge, Skeleton, ErrorState } from "../components/ui";
import { useApi } from "../lib/api";
import { CATEGORY, date, words } from "../lib/format";
import type { AppDetail, Citation, Claim, DocPages, Finding, Kind } from "../lib/types";
import { CaseHeader } from "./Workspace";

interface Row { claim: Claim; finding: Finding; cite?: Citation }
interface Hit { id: number; document_id: number; filename: string; page_no: number; char_start: number; char_end: number; text: string; score: number; rank: number; matched_terms: string[] }

function Passage({ docId, page, start, end }: { docId: number; page: number; start: number; end: number }) {
  const doc = useApi<DocPages>(`/documents/${docId}`);
  if (doc.error) return <ErrorState message={doc.error} retry={doc.reload} />;
  if (!doc.data) return <Skeleton lines={4} />;
  const text = doc.data.pages.find((p) => p.page_no === page)?.text ?? "";
  const d = doc.data.doc;
  return (
    <>
      <div className="sheet" style={{ padding: "16px 20px", margin: 0 }}>
        {start > 220 && "…"}{text.slice(Math.max(0, start - 220), start)}<mark className="active">{text.slice(start, end)}</mark>{text.slice(end, end + 220)}{text.length > end + 220 && "…"}
      </div>
      <dl className="kv" style={{ padding: 0 }}>
        <dt className="meta">Document</dt><dd style={{ margin: 0 }}>{d.filename}</dd>
        <dt className="meta">Category</dt><dd style={{ margin: 0 }}>{CATEGORY[d.category ?? "other"]} {d.category_source === "analyst" ? "(set by analyst)" : `(auto, ${Math.round((d.category_confidence ?? 0) * 100)}% keyword share)`}</dd>
        <dt className="meta">Uploaded</dt><dd style={{ margin: 0 }}>{date(d.uploaded_at)}</dd>
        <dt className="meta">Location</dt><dd className="num" style={{ margin: 0 }}>page {page}, characters {start}–{end}</dd>
      </dl>
    </>
  );
}

function SearchTab({ id }: { id: string }) {
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Hit | null>(null);
  const hits = useApi<Hit[]>(q ? `/applications/${id}/search?q=${encodeURIComponent(q)}` : null);
  const submit = (e: FormEvent) => { e.preventDefault(); setQ(draft.trim()); };
  return (
    <div className="panel">
      <header>
        <form className="row grow" onSubmit={submit} role="search">
          <input className="input grow" aria-label="Search passages" placeholder="Search passages, e.g. turnover year ended" value={draft} maxLength={200} onChange={(e) => setDraft(e.target.value)} />
          <button className="btn primary" disabled={!draft.trim()}><Search size={14} />Search</button>
        </form>
        <span className="meta">BM25 lexical ranking over this case’s documents</span>
      </header>
      {!q ? <Empty title="Search the source passages">Results show the rank, score and matched terms so you can see why each was returned.</Empty>
        : hits.error ? <ErrorState message={hits.error} retry={hits.reload} />
          : !hits.data ? <Skeleton />
            : !hits.data.length ? <Empty title="No passage matches">Matching is lexical: try the words used in the document.</Empty>
              : <ul className="list">{hits.data.map((h) => (
                <li key={h.id}><button className="item" onClick={() => setOpen(h)}>
                  <span className="num meta" style={{ width: 56, flex: "none" }}>#{h.rank}<br />{h.score.toFixed(2)}</span>
                  <span className="grow"><span className="meta">{h.filename} · p.{h.page_no} · matched {h.matched_terms.join(", ")}</span>
                    <span style={{ display: "block", whiteSpace: "pre-wrap", fontFamily: "var(--serif)" }}>{h.text}</span></span>
                </button></li>))}</ul>}
      {open && <Modal drawer title="Retrieved passage" onClose={() => setOpen(null)}><div className="pad stack"><Passage docId={open.document_id} page={open.page_no} start={open.char_start} end={open.char_end} /></div></Modal>}
    </div>
  );
}

export default function Evidence() {
  const { id } = useParams();
  const detail = useApi<AppDetail>(`/applications/${id}`);
  const findings = useApi<Finding[]>(`/applications/${id}/findings`);
  const [view, setView] = useState<"claims" | "search">("claims");
  const [kind, setKind] = useState<Kind | "">("");
  const [status, setStatus] = useState("");
  const [docName, setDoc] = useState("");
  const [text, setText] = useState("");
  const [open, setOpen] = useState<Row | null>(null);

  return (
    <Load q={detail}>{(d) => (
      <>
        <CaseHeader detail={d} current="evidence" />
        <div className="seg" style={{ marginBottom: 12 }}>
          <button aria-pressed={view === "claims"} onClick={() => setView("claims")}>Claims & citations</button>
          <button aria-pressed={view === "search"} onClick={() => setView("search")}>Passage search</button>
        </div>
        {view === "search" ? <SearchTab id={id!} /> : (
          <Load q={findings}>{(list) => {
            const rows: Row[] = list.flatMap((f) => f.claims.map((c) => ({ claim: c, finding: f, cite: c.citations[0] })));
            const shown = rows.filter((r) => (!kind || r.claim.kind === kind) && (!status || r.claim.check_status === status)
              && (!docName || r.claim.citations.some((c) => c.filename === docName))
              && (!text || (r.claim.statement + r.finding.title).toLowerCase().includes(text.toLowerCase())));
            const files = [...new Set(rows.flatMap((r) => r.claim.citations.map((c) => c.filename)))].sort();
            const uses = files.map((f) => ({ f, n: rows.filter((r) => r.claim.citations.some((c) => c.filename === f)).length }));
            const most = Math.max(1, ...uses.map((u) => u.n));
            return (
              <>
              <div className="sources" role="group" aria-label="Filter by source document">
                {uses.map((u) => (
                  <button key={u.f} aria-pressed={docName === u.f} onClick={() => setDoc(docName === u.f ? "" : u.f)}>
                    <span className="tower"><i style={{ height: `${(u.n / most) * 100}%` }} /></span>
                    <strong className="num">{u.n}</strong><span>{u.f}</span>
                  </button>
                ))}
              </div>
              <div className="panel">
                <header>
                  <div className="seg" role="group" aria-label="Statement type">
                    <button aria-pressed={!kind} onClick={() => setKind("")}>All <span className="num">{rows.length}</span></button>
                    {(Object.keys(KIND_LABEL) as Kind[]).map((k) => (
                      <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{KIND_LABEL[k]} <span className="num">{rows.filter((r) => r.claim.kind === k).length}</span></button>
                    ))}
                  </div>
                  <div className="row">
                    <select className="input" aria-label="Check status" value={status} onChange={(e) => setStatus(e.target.value)}>
                      <option value="">Any check status</option>
                      {[...new Set(rows.map((r) => r.claim.check_status))].map((s) => <option key={s} value={s}>{words(s)}</option>)}
                    </select>
                    <select className="input" aria-label="Document" value={docName} onChange={(e) => setDoc(e.target.value)}>
                      <option value="">Any document</option>{files.map((f) => <option key={f}>{f}</option>)}
                    </select>
                    <input className="input" aria-label="Filter statements" placeholder="Filter statements" value={text} onChange={(e) => setText(e.target.value)} />
                  </div>
                </header>
                {kind === "model_interpretation" && !shown.length ? <Empty title="No model interpretations">A language model has not been used on this case. All statements here come from source text or arithmetic.</Empty>
                  : !shown.length ? <Empty title="No statements match" action={<button className="btn" onClick={() => { setKind(""); setStatus(""); setDoc(""); setText(""); }}>Clear filters</button>} />
                    : (
                      <div className="scroll-x"><table className="stack-sm">
                        <thead><tr><th>Type</th><th>Statement</th><th>Source location</th><th>Retrieval</th><th>Check</th></tr></thead>
                        <tbody>{shown.map((r) => (
                          <tr key={r.claim.id} tabIndex={0} onClick={() => setOpen(r)} onKeyDown={(e) => e.key === "Enter" && setOpen(r)}>
                            <td><KindTag kind={r.claim.kind} /></td>
                            <td style={{ minWidth: 260 }}>{r.claim.statement}<div className="meta">{r.finding.title}</div></td>
                            <td className="num meta">{r.cite ? <>{r.cite.filename}<br />p.{r.cite.page_no} · {r.cite.char_start}–{r.cite.char_end}{r.claim.citations.length > 1 && ` · +${r.claim.citations.length - 1}`}</> : "No passage"}</td>
                            <td className="meta">{r.cite ? <>{words(r.cite.method)}{r.cite.rank ? <><br /><span className="num">BM25 #{r.cite.rank} · {r.cite.score?.toFixed(2)}</span></> : null}</> : "—"}</td>
                            <td><CheckStatus status={r.claim.check_status} /></td>
                          </tr>))}</tbody>
                      </table></div>
                    )}
              </div>
              </>
            );
          }}</Load>
        )}
        {open && (
          <Modal drawer title="Evidence" onClose={() => setOpen(null)}>
            <div className="pad stack">
              <div className={`claim ${open.claim.kind}`}><KindTag kind={open.claim.kind} /><p>{open.claim.statement}</p>{open.claim.formula && <p className="num meta">{open.claim.formula}</p>}</div>
              <div className="row"><CheckStatus status={open.claim.check_status} /><ReviewBadge state={open.finding.review_state} /></div>
              {!open.claim.citations.length && <p className="muted">No passage supports this statement. It records what is missing or cannot be determined.</p>}
              {open.claim.citations.map((c) => (
                <div key={c.id} className="stack" style={{ gap: 8 }}>
                  <Passage docId={c.document_id} page={c.page_no} start={c.char_start} end={c.char_end} />
                  {c.query && <p className="meta">Rule query “{c.query}”{c.rank ? ` ranked this passage #${c.rank}` : "; this passage came from the field extractor"}.</p>}
                  <Link className="btn" to={`/applications/${id}?finding=${open.finding.id}&cite=${c.id}`}>Open in workspace</Link>
                </div>
              ))}
            </div>
          </Modal>
        )}
      </>
    )}</Load>
  );
}
