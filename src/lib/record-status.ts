/**
 * Shared "is this record still live?" rules.
 *
 * Cancelled / voided records must never be counted at any stage of the sales
 * pipeline, and a draft invoice is an internal document — not a retail yet.
 */

const DEAD = new Set(["cancelled", "canceled", "void", "voided"]);

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

/** The one cancelled/void test used by every screen and every workflow step. */
export function isCancelledStatus(status: string | null | undefined): boolean {
  return DEAD.has(norm(status));
}

/** Any pipeline record (booking, allocation, insurance, registration). */
export function isLiveRecord(status: string | null | undefined): boolean {
  return !DEAD.has(norm(status));
}


/** An invoice that counts as a retail: not cancelled and not a draft. */
export function isLiveInvoice(status: string | null | undefined): boolean {
  const s = norm(status);
  return !DEAD.has(s) && s !== "draft";
}

/**
 * A retail: the bike is sold the moment a live invoice exists. Later stages
 * (insurance, registration) never change this — they come after the sale.
 */
export function isRetailedInvoice(status: string | null | undefined): boolean {
  return isLiveInvoice(status);
}

/** PostgREST filter value for excluding cancelled records. */
export const NOT_LIVE_STATUSES = "(cancelled,canceled,void,voided)";
/** PostgREST filter value for excluding non-retail invoices. */
export const NOT_LIVE_INVOICE_STATUSES = "(cancelled,canceled,void,voided,draft)";
