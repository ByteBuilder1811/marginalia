import { ArrowRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApi } from "../lib/api";
import type { Finding } from "../lib/types";
import { PageIcon } from "./icons";
import { EvidenceScale } from "./viz";

type Top = { id: number; application_id: string; title: string; company_name: string; claims: Finding["claims"] };

function seen() {
  try { return localStorage.getItem("ct-intro") === "1" || new URLSearchParams(location.search).has("nointro"); } catch { return true; }
}

/** Shown once to a first-time visitor: the product in one conflict. */
export default function Entrance() {
  const [done, setDone] = useState(seen);
  const q = useApi<{ attention: Top[] }>(done ? null : "/overview?days=30");
  const navigate = useNavigate();
  const box = useRef<HTMLDialogElement>(null);
  const top = q.data?.attention[0];
  useEffect(() => { if (top && !done && !box.current?.open) { box.current?.showModal(); box.current?.querySelector<HTMLElement>(".btn.primary")?.focus(); } }, [top, done]);
  if (done || !top) return null;
  const leave = (to?: string) => {
    try { localStorage.setItem("ct-intro", "1"); } catch { /* private mode: show again next time */ }
    box.current?.close();
    setDone(true);
    if (to) navigate(to);
  };
  return (
    <dialog className="entrance" ref={box} onCancel={() => leave()} aria-labelledby="entrance-title">
      <div className="entrance-in">
        <div className="rise entrance-mark" style={{ ["--d" as string]: "0ms" }}><PageIcon width={110} /></div>
        <p className="rise" style={{ ["--d" as string]: "60ms" }}>Marginalia · a demonstration with fictional companies</p>
        <h1 id="entrance-title" className="rise" style={{ ["--d" as string]: "120ms" }}>{top.company_name}<br /><em>Its documents do not agree.</em></h1>
        <div className="rise entrance-scale" style={{ ["--d" as string]: "420ms" }}><div inert><EvidenceScale claims={top.claims} /></div></div>
        <p className="rise" style={{ ["--d" as string]: "800ms" }}>Marginalia traces every finding back to the exact line it came from, and leaves the decision to a person.</p>
        <div className="row rise" style={{ ["--d" as string]: "980ms", justifyContent: "center" }}>
          <button className="btn primary" onClick={() => leave(`/applications/${top.application_id}/board?finding=${top.id}`)}>Show me the evidence <ArrowRight size={15} /></button>
          <button className="btn" onClick={() => leave()}>Explore on my own</button>
        </div>
      </div>
    </dialog>
  );
}
