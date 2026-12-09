import { LooseThread } from "./icons";
import { CalcIcon, ModelIcon, OpenIcon, SourceIcon } from "./icons";
import {
  AlertTriangle, Calculator, Check, CheckCircle2, Circle, CircleDashed, CircleSlash, Clock, Diamond,
  FileQuestion, HelpCircle, Info, Octagon, Quote, RefreshCw, Sparkles, X, XCircle,
} from "lucide-react";
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { words } from "../lib/format";
import type { Citation, Kind, ReviewState, Severity } from "../lib/types";

const SEV = { critical: Octagon, high: AlertTriangle, medium: Diamond, low: Circle, info: Info };
export function SeverityMark({ level, outcome }: { level: Severity; outcome?: string }) {
  if (outcome === "supported")
    return <span className="badge"><Check size={13} />Sources agree</span>;
  const Icon = SEV[level];
  return <span className={`badge sev-${level}`}><Icon size={13} fill={level === "critical" ? "currentColor" : "none"} />{words(level)}</span>;
}

const REVIEW: Record<ReviewState, [typeof Check, string, string]> = {
  unreviewed: [CircleDashed, "Unreviewed", ""],
  confirmed: [CheckCircle2, "Confirmed by reviewer", "t-verified"],
  dismissed: [CircleSlash, "Dismissed", ""],
  needs_more_info: [Clock, "Needs information", "t-warn"],
};
export function ReviewBadge({ state }: { state: ReviewState }) {
  const [Icon, label, tone] = REVIEW[state];
  return <span className={`badge box ${tone}`}><Icon size={12} />{label}</span>;
}

const KIND: Record<Kind, [React.ComponentType<{ size?: number }>, string, string, string]> = {
  source_fact: [SourceIcon, "Source fact", "t-accent", "Text quoted from an uploaded document at a stored position."],
  calculated_fact: [CalcIcon, "Calculated", "", "Arithmetic performed by Marginalia on cited source facts."],
  model_interpretation: [ModelIcon, "Model, unverified", "t-warn", "Written by a language model. It is not evidence and has not been verified."],
  unresolved_claim: [OpenIcon, "Unresolved", "t-unresolved", "The evidence on file is not enough to settle this."],
};
export const KIND_LABEL = Object.fromEntries(Object.entries(KIND).map(([k, v]) => [k, v[1]])) as Record<Kind, string>;
export function KindTag({ kind }: { kind: Kind }) {
  const [Icon, label, tone, help] = KIND[kind];
  return <Tip text={help}><span className={`badge ${tone}`}><Icon size={12} />{label}</span></Tip>;
}

export function CheckStatus({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    source_matched: ["Source-matched", "The quoted text was found at the stored position. This is a machine check, not a human review."],
    calc_reproduced: ["Calculation shown", "The formula and its cited inputs are shown so you can reproduce it."],
    unsupported: ["No source", "No passage supports this statement."],
    not_checked: ["Not checked", "No automated check applies to this statement."],
  };
  const [label, help] = map[status] ?? [words(status), ""];
  return <Tip text={help}><span className="meta">{label}</span></Tip>;
}

const STATUS: Record<string, [typeof Check, string]> = {
  draft: [Circle, ""], processing: [RefreshCw, "t-accent"], in_review: [Clock, "t-accent"], awaiting_documents: [FileQuestion, "t-warn"],
  decision_ready: [CheckCircle2, ""], approved: [Check, "t-verified"], declined: [XCircle, "t-critical"],
};
export function StatusBadge({ status }: { status: string }) {
  const [Icon, tone] = STATUS[status] ?? [Circle, ""];
  return <span className={`badge ${tone}`}><Icon size={13} />{words(status)}</span>;
}
export function RiskBadge({ band }: { band: string }) {
  const level = { high: 4, elevated: 3, moderate: 2, low: 1 }[band] ?? 0;
  return (
    <span className={`badge ${band === "high" ? "t-critical" : band === "elevated" ? "t-warn" : ""}`}>
      <span aria-hidden="true" className="meter">{[1, 2, 3, 4].map((i) => <i key={i} className={i <= level ? "on" : ""} />)}</span>{words(band)}
    </span>
  );
}

export function Tip({ text, children }: { text: string; children: ReactNode }) {
  return <span className="tip" tabIndex={0}>{children}<span role="tooltip">{text}</span></span>;
}

export function CiteChip({ cite, active, onClick }: { cite: Citation; active?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="chip" aria-current={active || undefined} onClick={onClick} title={`${cite.filename}, page ${cite.page_no}: “${cite.quote}”`}>
      <SourceIcon size={12} /><span>{cite.filename} · p.{cite.page_no}</span>
    </button>
  );
}

export function Skeleton({ lines = 5 }: { lines?: number }) {
  return (
    <div className="pad stack" aria-busy="true" aria-label="Loading">
      {Array.from({ length: lines }, (_, i) => <div key={i} className="skel" style={{ width: `${92 - (i % 3) * 18}%` }} />)}
    </div>
  );
}
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="state"><LooseThread /><h2>{title}</h2>{children && <p>{children}</p>}{action}</div>;
}
export function ErrorState({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="state" role="alert">
      <LooseThread broken />
      <h2>This could not be loaded</h2><p>{message}</p>
      <button className="btn" onClick={retry}><RefreshCw size={14} />Try again</button>
    </div>
  );
}
/** Renders loading / error states and hands data to children once present. */
export function Load<T>({ q, children, lines }: { q: { data?: T; error?: string; reload: () => void }; children: (d: T) => ReactNode; lines?: number }) {
  if (q.data !== undefined) return <>{children(q.data)}</>;
  if (q.error) return <div className="panel"><ErrorState message={q.error} retry={q.reload} /></div>;
  return <div className="panel"><Skeleton lines={lines ?? 8} /></div>;
}

export function Modal({ title, onClose, children, drawer }: { title: string; onClose: () => void; children: ReactNode; drawer?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const box = ref.current!;
    const focusable = () => [...box.querySelectorAll<HTMLElement>("button,a[href],input,select,textarea,[tabindex='0']")].filter((e) => !(e as HTMLButtonElement).disabled);
    if (!box.contains(document.activeElement)) (box.querySelector<HTMLElement>("[data-autofocus]") ?? focusable()[0])?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
      if (e.key !== "Tab") return;
      const items = focusable();
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); before?.focus(); };
  }, []);
  return (
    <div className={`scrim ${drawer ? "drawer-scrim" : ""}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={drawer ? "drawer" : "dialog"} role="dialog" aria-modal="true" aria-label={title}>
        <div className="row between pad" style={{ borderBottom: "1px solid var(--rule)" }}>
          <h2>{title}</h2>
          <button className="btn ghost icon" aria-label="Close" title="Close (Esc)" onClick={onClose}><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

const ToastCtx = createContext<(message: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function Toasts({ children }: { children: ReactNode }) {
  const [list, set] = useState<{ id: number; message: string; bad?: boolean }[]>([]);
  const push = useCallback((message: string, bad?: boolean) => {
    const id = Date.now() + Math.random();
    set((l) => [...l.slice(-2), { id, message, bad }]);
    setTimeout(() => set((l) => l.filter((t) => t.id !== id)), bad ? 8000 : 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {list.map((t) => <div key={t.id} className="toast">{t.bad ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}<span>{t.message}</span></div>)}
      </div>
    </ToastCtx.Provider>
  );
}
