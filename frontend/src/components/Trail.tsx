import { dateTime, words } from "../lib/format";
import type { Audit, Citation, Finding } from "../lib/types";
import { CheckStatus, CiteChip, KindTag } from "./ui";

/** The evidence chain behind one finding: typed claims, formulas and citations. */
export function ClaimList({ finding, activeCite, onCite }: { finding: Finding; activeCite?: number; onCite: (c: Citation) => void }) {
  return (
    <ol className="list stack" style={{ gap: 12 }}>
      {finding.claims.map((c) => (
        <li key={c.id} className={`claim ${c.kind}`} style={{ borderBottom: 0 }}>
          <div className="row between"><KindTag kind={c.kind} /><CheckStatus status={c.check_status} /></div>
          <p>{c.statement}</p>
          {c.formula && <p className="num meta">{c.formula}</p>}
          {c.citations.length > 0 && (
            <div className="row" style={{ gap: 4, marginTop: 4 }}>
              {c.citations.map((x) => <CiteChip key={x.id} cite={x} active={x.id === activeCite} onClick={() => onCite(x)} />)}
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

export function AuditList({ items, showCompany }: { items: Audit[]; showCompany?: boolean }) {
  return (
    <ol className="list">
      {items.map((a) => (
        <li key={a.id} className="item" style={{ cursor: "default" }}>
          <span className="meta num" style={{ width: 92, flex: "none" }}>{dateTime(a.ts)}</span>
          <span className="grow">
            <strong>{words(a.action)}</strong>
            {showCompany && a.company_name && <span className="muted"> · {a.company_name}</span>}
            {(a.detail.title || a.detail.filename) && <span className="meta" style={{ display: "block" }}>{a.detail.title || a.detail.filename}</span>}
            {a.detail.note && <span style={{ display: "block" }}>“{a.detail.note}”</span>}
          </span>
          <span className="meta">{a.actor.replace("analyst:", "")}</span>
        </li>
      ))}
    </ol>
  );
}
