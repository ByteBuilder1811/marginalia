export type Severity = "critical" | "high" | "medium" | "low" | "info";
export type ReviewState = "unreviewed" | "confirmed" | "dismissed" | "needs_more_info";
export type Kind = "source_fact" | "calculated_fact" | "model_interpretation" | "unresolved_claim";

export interface App {
  id: string; company_name: string; product: string; requested_amount: number; analyst: string;
  status: string; risk_band: string; is_history: number; created_at: string; updated_at: string;
  docs_total: number; docs_complete: number; docs_failed: number;
  findings_open: number; findings_reviewed: number; critical_open: number;
}
export interface Citation {
  id: number; claim_id: number; document_id: number; filename: string; category: string; page_no: number;
  char_start: number; char_end: number; quote: string; method: string; query: string | null;
  score: number | null; rank: number | null;
}
export interface Claim {
  id: number; finding_id: number; kind: Kind; statement: string; value: string | null;
  formula: string | null; check_status: string; citations: Citation[];
}
export interface Review { id: number; decision: ReviewState; note: string; reviewer: string; previous_state: string; created_at: string }
export interface Finding {
  id: number; application_id: string; rule_id: string; rule_title: string; severity: Severity; title: string;
  explanation: string; why: string; outcome: "discrepancy" | "insufficient_evidence" | "supported";
  review_state: ReviewState; created_at: string; claims: Claim[]; reviews: Review[];
}
export interface QueueItem extends Finding { company_name: string; age_hours: number; priority: number }
export interface Doc {
  id: number; filename: string; category: string | null; category_confidence: number | null; category_source: string;
  status: string; error: string | null; page_count: number; size_bytes: number; uploaded_at: string;
  stages: { stage: string; state: string; started_at: string; finished_at: string | null; error: string | null }[];
}
export interface Field { id: number; document_id: number; filename: string; category: string; field: string; raw: string; value: string | null; page_no: number; char_start: number; char_end: number }
export interface AppDetail { app: App; documents: Doc[]; fields: Field[]; checklist: { category: string; label: string; document_ids: number[] }[] }
export interface DocPages { doc: Doc; pages: { page_no: number; text: string }[]; fields: Field[] }
export interface Audit { id: number; ts: string; actor: string; application_id: string | null; finding_id: number | null; action: string; company_name: string | null; detail: Record<string, string> }
