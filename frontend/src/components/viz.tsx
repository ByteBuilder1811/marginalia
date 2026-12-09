import { useEffect, useState, RefObject } from "react";
import { Link } from "react-router-dom";
import { CATEGORY, compactGbp, gbp } from "../lib/format";
import type { App, Citation, Finding } from "../lib/types";

/** The money figures behind a finding drawn to one scale, so the disagreement is visible. */
export function EvidenceScale({ claims, onCite }: { claims: Finding["claims"]; onCite?: (c: Citation) => void }) {
  const rows = claims.flatMap((c) => {
    const cite = c.citations[0];
    return c.kind === "source_fact" && cite && c.value?.startsWith("£")
      ? [{ id: c.id, cite, value: Number(c.value.replace(/[^\d.-]/g, "")), label: c.statement }] : [];
  });
  // Only comparable figures: at least two, from different documents, of the same kind.
  const subject = (label: string) => label.split(" states ")[1]?.split(":")[0];
  const same = rows.filter((r) => subject(r.label) === subject(rows[0]?.label ?? ""));
  if (same.length < 2) return null;
  const max = Math.max(...same.map((r) => r.value));
  const min = Math.min(...same.map((r) => r.value));
  return (
    <figure className="scale" style={{ margin: 0 }}>
      <figcaption className="meta">{subject(same[0].label)?.replace(/^a /, "")} by source{max !== min && <> · spread <strong className="num t-critical">{gbp(max - min)}</strong></>}</figcaption>
      {same.map((r) => (
        <button key={r.id} type="button" className={`scale-row ${r.value === min && max !== min ? "low" : ""}`} onClick={() => onCite?.(r.cite)} aria-label={`${r.label}. Show source.`}>
          <span className="meta">{CATEGORY[r.cite.category]}</span>
          <span className="track">
            <span className="fill" style={{ width: `${(r.value / max) * 100}%` }} />
            {r.value < max && <span className="gap" style={{ left: `${(r.value / max) * 100}%`, right: 0 }} />}
          </span>
          <strong>{gbp(r.value)}</strong>
        </button>
      ))}
    </figure>
  );
}

/** Active cases placed by amount requested (x, log) and open findings (y). */
export function Constellation({ apps }: { apps: App[] }) {
  const [hover, setHover] = useState<App | null>(null);
  const W = 640, H = 280, L = 34, B = 30;
  const xs = apps.map((a) => Math.log10(a.requested_amount || 1));
  const lo = Math.min(...xs) - 0.12, hi = Math.max(...xs) + 0.12;
  const top = Math.max(3, ...apps.map((a) => a.findings_open)) + 0.6;
  const x = (v: number) => L + ((Math.log10(v) - lo) / (hi - lo || 1)) * (W - L - 16);
  const y = (v: number) => H - B - (v / top) * (H - B - 18);
  const tone = (a: App) => (a.risk_band === "high" ? "var(--dot-crit)" : a.risk_band === "elevated" ? "var(--dot-warn)" : "var(--dot-ok)");
  const seen = new Map<string, number>();
  return (
    <div className="pad">
      <svg className="constellation" viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label="Active applications by amount requested and open findings">
        {Array.from({ length: Math.floor(top) + 1 }, (_, i) => (
          <g key={i}><line x1={L} x2={W} y1={y(i)} y2={y(i)} stroke="var(--rule)" /><text x={L - 10} y={y(i) + 3} fontSize="12" textAnchor="end" fill="var(--ink-3)" fontFamily="var(--mono)">{i}</text></g>
        ))}
        {[25e3, 50e3, 100e3, 250e3, 500e3, 1e6].filter((v) => Math.log10(v) > lo && Math.log10(v) < hi).map((v) => (
          <g key={v}><line x1={x(v)} x2={x(v)} y1={12} y2={H - B} stroke="var(--rule)" strokeDasharray="2 5" /><text x={x(v)} y={H - 10} fontSize="12" textAnchor="middle" fill="var(--ink-3)" fontFamily="var(--mono)">{compactGbp(v)}</text></g>
        ))}
        {apps.map((a) => {
          const key = `${Math.round(x(a.requested_amount) / 18)}:${a.findings_open}`;
          const n = seen.get(key) ?? 0;
          seen.set(key, n + 1);
          const cx = x(a.requested_amount) + n * 20, cy = y(a.findings_open);
          return (
            <Link key={a.id} to={`/applications/${a.id}`} aria-label={`${a.company_name}: ${a.findings_open} open findings, ${a.risk_band} risk`}
              onMouseEnter={() => setHover(a)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(a)} onBlur={() => setHover(null)}>
              <circle cx={cx} cy={cy} r="18" fill={tone(a)} className="halo" />
              {a.risk_band === "high" ? <rect x={cx - 7} y={cy - 7} width="14" height="14" transform={`rotate(45 ${cx} ${cy})`} fill={tone(a)} />
                : <circle className="node" cx={cx} cy={cy} r="8" fill={a.risk_band === "low" ? "transparent" : tone(a)} stroke={tone(a)} strokeWidth="2.5" />}
              <text x={cx} y={cy - 22} fontSize="12" textAnchor="middle" fill="var(--ink-2)">{a.company_name.split(" ")[0]}</text>
            </Link>
          );
        })}
      </svg>
      <p className="meta row between" aria-live="polite">
        <span>{hover ? `${hover.company_name} · ${compactGbp(hover.requested_amount)} · ${hover.findings_open} open · ${hover.risk_band} risk` : "Up = more open findings · right = larger request"}</span>
        <span>◆ high  ● elevated or moderate  ○ low</span>
      </p>
    </div>
  );
}

export function Ring({ value, label, detail }: { value: number | null | undefined; label: string; detail: string }) {
  const R = 40, C = 2 * Math.PI * R;
  return (
    <div className="ring">
      <svg width="104" height="104" viewBox="0 0 104 104" role="img" aria-label={`${label}: ${value == null ? "no data" : `${(value * 100).toFixed(1)}%`}`}>
        <circle cx="52" cy="52" r={R} fill="none" stroke="var(--rule)" strokeWidth="7" />
        {value != null && <circle cx="52" cy="52" r={R} fill="none" stroke="var(--glow)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${C * value} ${C}`} transform="rotate(-90 52 52)" style={{ filter: "drop-shadow(0 0 5px var(--glow))" }} />}
        <text x="52" y="58" textAnchor="middle" fontSize="19" fontFamily="var(--mono)" fill="var(--ink)">{value == null ? "—" : `${Math.round(value * 100)}%`}</text>
      </svg>
      <strong>{label}</strong><span className="meta num">{detail}</span>
    </div>
  );
}

/** A live connector from the selected citation chip to the highlighted passage. */
export function TrailLine({ host, deps }: { host: RefObject<HTMLDivElement | null>; deps: unknown[] }) {
  const [path, setPath] = useState<{ d: string; a: [number, number]; b: [number, number] } | null>(null);
  useEffect(() => {
    const root = host.current;
    if (!root) return;
    let frame = 0;
    let last = "";
    const draw = () => {
      const mark = root.querySelector("#active-cite");
      const chip = root.querySelector(".trail .chip[aria-current=true]");
      if (!mark || !chip) return void (last = "", setPath(null));
      const o = root.getBoundingClientRect();
      const m = mark.getBoundingClientRect(), c = chip.getBoundingClientRect();
      const view = mark.closest(".col-body")!.getBoundingClientRect(), side = chip.closest(".col-body")!.getBoundingClientRect();
      // Hide the line when either end is scrolled out of sight.
      if (m.bottom < view.top || m.top > view.bottom || c.bottom < side.top || c.top > side.bottom) return void (last = "", setPath(null));
      const a: [number, number] = [c.left - o.left, c.top + c.height / 2 - o.top];
      const b: [number, number] = [m.right - o.left + 3, m.top + m.height / 2 - o.top];
      const bend = Math.max(40, (a[0] - b[0]) / 2);
      const d = `M${a[0]},${a[1]} C${a[0] - bend},${a[1]} ${b[0] + bend},${b[1]} ${b[0]},${b[1]}`;
      if (d !== last) { last = d; setPath({ a, b, d }); }
    };
    const queue = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); };
    // Fonts and late content can move either end without firing an event, so also re-measure on a slow tick.
    const tick = window.setInterval(draw, 250);
    draw();
    root.addEventListener("scroll", queue, true);
    window.addEventListener("resize", queue);
    return () => { clearInterval(tick); cancelAnimationFrame(frame); root.removeEventListener("scroll", queue, true); window.removeEventListener("resize", queue); };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  if (!path) return null;
  return (
    <svg className="trail-line" aria-hidden="true">
      <path d={path.d} /><circle cx={path.a[0]} cy={path.a[1]} r="3.5" /><circle cx={path.b[0]} cy={path.b[1]} r="3.5" />
    </svg>
  );
}
