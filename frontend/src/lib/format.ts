export const gbp = (n: number) => `£${n.toLocaleString("en-GB")}`;
export const compactGbp = (n: number) =>
  n >= 1e6 ? `£${(n / 1e6).toFixed(n % 1e6 ? 2 : 0)}m` : n >= 1e3 ? `£${Math.round(n / 1e3)}k` : `£${n}`;
export const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
export const dateTime = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export function ago(iso: string) {
  const h = (Date.now() - Date.parse(iso)) / 36e5;
  return h < 1 ? "just now" : h < 24 ? `${Math.floor(h)}h ago` : `${Math.floor(h / 24)}d ago`;
}
export const PRODUCT: Record<string, string> = { term_loan: "Term loan", overdraft: "Overdraft", asset_finance: "Asset finance" };
export const CATEGORY: Record<string, string> = {
  application_form: "Application form", financial_statements: "Financial statements", tax_return: "Tax return",
  bank_statement: "Bank statement", registry_extract: "Registry extract", management_accounts: "Management accounts", other: "Other",
};
export const words = (s: string) => s.replace(/[_.]/g, " ").replace(/^./, (c) => c.toUpperCase());
