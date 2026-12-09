import { useState } from "react";
import { useAuth } from "../lib/auth";
import { send } from "../lib/api";
import type { Finding, ReviewState } from "../lib/types";
import { Modal, ReviewBadge, SeverityMark, useToast } from "./ui";

const OPTIONS: [ReviewState, string, string][] = [
  ["confirmed", "Confirm", "The finding is correct and stands."],
  ["needs_more_info", "Needs information", "It cannot be settled with the evidence on file."],
  ["dismissed", "Dismiss", "The finding is wrong or explained."],
  ["unreviewed", "Reopen", "Withdraw the earlier decision."],
];
export const reviewerName = () => localStorage.getItem("ct-reviewer") ?? "";

export default function DecisionDialog({ finding, onClose, onDone }: { finding: Finding; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [decision, setDecision] = useState<ReviewState | null>(null);
  const [note, setNote] = useState("");
  const { user, can, why } = useAuth();
  const [reviewer, setReviewer] = useState(user?.name ?? reviewerName());
  const [step, setStep] = useState<"form" | "confirm">("form");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const needsNote = decision !== "confirmed";
  const ready = decision && reviewer.trim().length >= 2 && (!needsNote || note.trim().length >= 5);

  async function record() {
    setBusy(true);
    setError("");
    try {
      await send(`/findings/${finding.id}/decision`, { decision, note, reviewer, confirm: true });
      localStorage.setItem("ct-reviewer", reviewer.trim());
      toast("Decision recorded in the audit trail.");
      onDone();
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  if (!can("decide")) return (
    <Modal title="Your role cannot record decisions" onClose={onClose}>
      <div className="pad stack">
        <p>{why("decide")}</p>
        <p className="muted">You can still read every source and note. Ask a reviewer to confirm or dismiss this finding.</p>
        <div className="row" style={{ justifyContent: "flex-end" }}><button className="btn" onClick={onClose} autoFocus>Close</button></div>
      </div>
    </Modal>
  );
  return (
    <Modal title={step === "form" ? "Record a review decision" : "Confirm this decision"} onClose={onClose}>
      <div className="pad stack">
        <div><SeverityMark level={finding.severity} /><h3>{finding.title}</h3></div>
        {step === "form" ? (
          <>
            <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 6 }}>
              <legend className="sr">Decision</legend>
              {OPTIONS.filter(([k]) => k !== "unreviewed" || finding.review_state !== "unreviewed").map(([key, label, help]) => (
                <label key={key} className="row" style={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
                  <input type="radio" name="decision" checked={decision === key} onChange={() => setDecision(key)} />
                  <span><strong>{label}</strong> <span className="muted">{help}</span></span>
                </label>
              ))}
            </fieldset>
            <label className="label">Note {needsNote ? "(required)" : "(optional)"}
              <textarea className="input" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did you check, and what did you conclude?" />
            </label>
            <label className="label">Reviewer name
              <input className="input" value={reviewer} maxLength={60} readOnly={!!user} onChange={(e) => setReviewer(e.target.value)} placeholder="Recorded in the audit trail" />
            </label>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button className="btn" onClick={onClose}>Cancel</button>
              <button className="btn primary" disabled={!ready} onClick={() => setStep("confirm")}>Review decision</button>
            </div>
          </>
        ) : (
          <>
            <p>This marks the finding as <ReviewBadge state={decision!} /> under the name <strong>{reviewer}</strong>.</p>
            {note && <p className="claim">{note}</p>}
            <p className="meta">The decision and note are added to the audit trail and cannot be deleted. You can record a later decision.</p>
            {error && <p className="t-critical" role="alert">{error}</p>}
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button className="btn" onClick={() => setStep("form")}>Back</button>
              <button className={`btn ${decision === "dismissed" ? "danger" : "primary"}`} disabled={busy} onClick={record} autoFocus>{busy ? "Recording…" : "Record decision"}</button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
