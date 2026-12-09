"""Optional model interpretation. Output is stored as an unreviewed claim and never as a fact."""
import logging
import re

from . import config, db

log = logging.getLogger("marginalia")
FALLBACK_MODELS = {"claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-fable-5-2"}
SYSTEM = ("You assist a credit analyst. Using only the numbered claims provided, write two sentences on what "
          "the analyst should check next. Cite claim numbers like [3]. Do not state that anything is verified, "
          "and do not add facts that are not in the claims.")


def interpret(application_id: str, path=None):
    if not config.llm_enabled():
        return
    try:
        import anthropic
        client = anthropic.Anthropic()
    except Exception:
        log.warning("Interpretation is enabled but the anthropic package is not available.")
        return
    with db.session(path) as con:
        findings = db.rows(con, "SELECT * FROM findings WHERE application_id=? AND superseded=0 "
                                "AND outcome!='supported'", application_id)
        for f in findings:
            claims = db.rows(con, "SELECT * FROM claims WHERE finding_id=? ORDER BY id", f["id"])
            if any(c["kind"] == "model_interpretation" for c in claims):
                continue
            listing = "\n".join(f"[{c['id']}] {c['statement']}" for c in claims)
            try:
                request = dict(model=config.llm_model(), max_tokens=16000, system=SYSTEM,
                               messages=[{"role": "user", "content": f"Finding: {f['title']}\n{listing}"}])
                if config.llm_model() in FALLBACK_MODELS:
                    # Let the API retry on another model if a safety classifier declines.
                    msg = client.beta.messages.create(betas=["server-side-fallback-2026-07-01"],
                                                      fallbacks="default", **request)
                else:
                    msg = client.messages.create(**request)
            except Exception as exc:
                log.warning("Interpretation failed: %s", type(exc).__name__)
                return
            if msg.stop_reason == "refusal":
                continue
            text = " ".join(b.text for b in msg.content if b.type == "text").strip()
            known = {str(c["id"]) for c in claims}
            cited = set(re.findall(r"\[(\d+)\]", text))
            if text and cited and cited <= known:
                db.insert(con, "claims", finding_id=f["id"], kind="model_interpretation", statement=text,
                          value=None, formula=None, check_status="not_checked")
