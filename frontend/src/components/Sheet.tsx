import { useMemo } from "react";
import { segment } from "../lib/highlight";
import type { Citation } from "../lib/types";

/** One page of source text, rendered exactly as parsed so stored offsets line up. */
export default function Sheet({ text, pageNo, pages, cites, activeId, findingCites, find, onCite }: {
  text: string; pageNo: number; pages: number; cites: Citation[]; activeId?: number;
  findingCites: Set<number>; find: string; onCite: (c: Citation) => void;
}) {
  const parts = useMemo(() => {
    const spans = cites.map((c) => ({ id: c.id, start: c.char_start, end: c.char_end }));
    const needle = find.trim().toLowerCase();
    if (needle.length > 1) {
      const hay = text.toLowerCase();
      for (let i = hay.indexOf(needle), n = 1; i >= 0; i = hay.indexOf(needle, i + needle.length), n++)
        spans.push({ id: -n, start: i, end: i + needle.length });
    }
    return segment(text, spans);
  }, [text, cites, find]);
  const anchored = new Set<number>();
  return (
    <article className="sheet" aria-label={`Page ${pageNo} of ${pages}`}>
      {parts.map((p) => {
        if (!p.ids.length) return <span key={p.start}>{p.text}</span>;
        const real = p.ids.filter((i) => i > 0);
        if (!real.length) return <mark key={p.start} className="hit">{p.text}</mark>;
        const active = activeId !== undefined && real.includes(activeId);
        const target = active ? activeId! : real.find((i) => findingCites.has(i)) ?? real[0];
        const first = active && !anchored.has(activeId!);
        if (first) anchored.add(activeId!);
        return (
          <mark key={p.start} id={first ? "active-cite" : undefined} tabIndex={0} role="button"
            className={active ? "active" : real.some((i) => findingCites.has(i)) ? "in-finding" : ""}
            aria-label={`Cited passage: ${p.text}`}
            onClick={() => onCite(cites.find((c) => c.id === target)!)}
            onKeyDown={(e) => e.key === "Enter" && onCite(cites.find((c) => c.id === target)!)}>
            {p.text}
          </mark>
        );
      })}
      <span className="pageno">p. {pageNo} / {pages}</span>
    </article>
  );
}
