import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number };
const base = (size = 16): SVGProps<SVGSVGElement> => ({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true });

/** The Marginalia mark: the serif M of the wordmark, set beside a margin rule with a gold note on it (the finding). */
export function Mark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className="mark">
      <defs>
        <linearGradient id="mk-t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#a99cff" /><stop offset="1" stopColor="#5b4ae0" /></linearGradient>
        <radialGradient id="mk-g" cx=".3" cy=".25" r=".9"><stop offset="0" stopColor="#fff" stopOpacity=".35" /><stop offset=".6" stopColor="#fff" stopOpacity="0" /></radialGradient>
      </defs>
            <rect width="48" height="48" rx="14" fill="url(#mk-t)" /><rect width="48" height="48" rx="14" fill="url(#mk-g)" />
      <rect x="8" y="9" width="5.5" height="30" rx="2" fill="#fff" fillOpacity=".92" /><rect x="34.5" y="9" width="5.5" height="30" rx="2" fill="#fff" fillOpacity=".92" />
      <rect x="17" y="9" width="14" height="5.5" rx="1.8" fill="#fff" />
      <circle className="mark-find" cx="19.6" cy="21.5" r="2.9" fill="#ffc861" /><path d="M25.5 21.5h5" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M17.5 28h13M17.5 34h13" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}
/** An unfinished trail, for empty and error states. */
export function LooseThread({ broken = false }: { broken?: boolean }) {
  return (
    <svg className="loose" width="132" height="64" viewBox="0 0 132 64" aria-hidden="true" fill="none">
      <path d="M8 44C28 44 36 20 58 20s26 24 46 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray={broken ? "2 7" : undefined} opacity=".7" />
      <circle cx="8" cy="44" r="5" fill="currentColor" opacity=".35" /><circle cx="58" cy="20" r="5" fill="currentColor" opacity=".35" />
      <circle cx="104" cy="44" r="6.5" stroke="#ffd37a" strokeWidth="2" strokeDasharray="3 3" />
    </svg>
  );
}
/** Source fact: a passage with its anchor. */
export const SourceIcon = ({ size, ...r }: P) => (<svg {...base(size)} {...r}><path d="M5 5h10M5 9h14M5 13h8" /><path d="M5 18.5h14" strokeWidth="3" opacity=".55" /></svg>);
/** Calculated: two figures joined. */
export const CalcIcon = ({ size, ...r }: P) => (<svg {...base(size)} {...r}><path d="M6 8h5M8.5 5.5v5M13 8h5" /><path d="M6 16h5M13 14.5h5M13 17.5h5" /></svg>);
/** Model interpretation: a spark, deliberately unfilled. */
export const ModelIcon = ({ size, ...r }: P) => (<svg {...base(size)} {...r}><path d="M12 3.5c.7 4.6 2.9 6.8 7.5 8.5-4.6 1.7-6.8 3.9-7.5 8.5-.7-4.6-2.9-6.8-7.5-8.5 4.6-1.7 6.8-3.9 7.5-8.5Z" strokeDasharray="2.6 2.2" /></svg>);
/** Unresolved: an open thread. */
export const OpenIcon = ({ size, ...r }: P) => (<svg {...base(size)} {...r}><path d="M4 15c3 0 4-6 8-6s5 4 8 4" /><circle cx="20" cy="13" r="1.6" strokeDasharray="1.6 1.6" /></svg>);

/** Sidebar toggle: a window with a left panel; the chevron points the way the panel will move. */
export function SidebarToggleIcon({ open, size = 18 }: { open: boolean; size?: number }) {
  return (
    <svg className="sb-icon" data-open={open} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="4.5" />
      <path className="sb-panel" d="M9.5 4v16" />
      <path className="sb-chev" d="M16.2 9.5 13.7 12l2.5 2.5" />
    </svg>
  );
}

/** The page-and-margins lockup. Large placements only (120px wide and up); use `Mark` below that. */
export function Lockup({ width = 320 }: { width?: number }) {
  return (
    <span className="lockup" style={{ width }} role="img" aria-label="Marginalia">
      <img className="lockup-light" src="/logo-citation.svg" alt="" width={width} />
      <img className="lockup-dark" src="/logo-citation-dark.svg" alt="" width={width} />
    </span>
  );
}

/** The page icon on its own, theme-aware. For placements 64px wide and up; use `Mark` below that. */
export function PageIcon({ width = 120, className }: { width?: number; className?: string }) {
  return (
    <span className={`lockup ${className ?? ""}`} style={{ width }} aria-hidden="true">
      <img className="lockup-light" src="/logo-citation-icon.svg" alt="" width={width} />
      <img className="lockup-dark" src="/logo-citation-icon-dark.svg" alt="" width={width} />
    </span>
  );
}
