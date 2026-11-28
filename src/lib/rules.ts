// Pure workshop rules (no database access) so they are easy to test. Money is integer cents.

export type OrderStatus = "RECEIVED" | "DIAGNOSING" | "AWAITING_APPROVAL" | "APPROVED" | "IN_REPAIR" | "READY" | "COMPLETED" | "CANCELLED";

/** Labour cost of one line: hours are stored in tenths (15 = 1.5 h). Rounded to whole cents. */
export const labourLineCents = (hoursTenths: number, rateCents: number) => Math.round((hoursTenths * rateCents) / 10);

export type Totals = { labourCents: number; partsCents: number; subtotalCents: number; vatCents: number; totalCents: number };

/** Estimate / invoice totals. VAT is calculated once on the subtotal (not per line) and rounded to whole cents. */
export function totals(labour: { hoursTenths: number; rateCents: number }[], parts: { quantity: number; unitPriceCents: number }[], vatBp: number): Totals {
  const labourCents = labour.reduce((s, l) => s + labourLineCents(l.hoursTenths, l.rateCents), 0);
  const partsCents = parts.reduce((s, p) => s + p.quantity * p.unitPriceCents, 0);
  const subtotalCents = labourCents + partsCents;
  const vatCents = Math.round((subtotalCents * vatBp) / 10_000);
  return { labourCents, partsCents, subtotalCents, vatCents, totalCents: subtotalCents + vatCents };
}

/** Shows only the last two characters of a registration identifier on public pages. */
export function maskPlate(plate: string): string {
  const p = plate.replace(/[\s-]/g, "");
  if (p.length <= 2) return "••";
  return `${"•".repeat(Math.min(4, p.length - 2))}${p.slice(-2)}`;
}

export const validPlate = (s: string) => /^[A-Za-z0-9 -]{2,10}$/.test(s.trim());
export const validYear = (y: number, thisYear: number) => Number.isInteger(y) && y >= 1980 && y <= thisYear + 1;

export const isClosed = (s: OrderStatus) => s === "COMPLETED" || s === "CANCELLED";

/** A job is overdue when its due date is before today and it is not finished or cancelled. */
export const isOverdue = (dueDate: string, status: OrderStatus, today: string) => !isClosed(status) && dueDate < today;

export const partsAlert = (stock: number, lowStockAt: number) => stock <= lowStockAt;

export const FLOW = ["RECEIVED", "DIAGNOSING", "AWAITING_APPROVAL", "APPROVED", "IN_REPAIR", "READY", "COMPLETED"] as const;

export function nextStatus(s: OrderStatus): OrderStatus | null {
  if (isClosed(s)) return null;
  return FLOW[FLOW.indexOf(s as (typeof FLOW)[number]) + 1];
}

export type Ctx = { hasLines: boolean; hasMechanic: boolean };
export type MoveCheck = "OK" | "BAD_TRANSITION" | "NO_LINES" | "NO_MECHANIC";

/**
 * Allowed moves: one step forward at a time. The estimate needs at least one line before the customer can approve it,
 * repair needs a mechanic, and cancelling is only possible before the repair starts.
 */
export function checkMove(from: OrderStatus, to: OrderStatus, ctx: Ctx): MoveCheck {
  if (to === "CANCELLED") return ["RECEIVED", "DIAGNOSING", "AWAITING_APPROVAL", "APPROVED"].includes(from) ? "OK" : "BAD_TRANSITION";
  if (nextStatus(from) !== to) return "BAD_TRANSITION";
  if (to === "AWAITING_APPROVAL" && !ctx.hasLines) return "NO_LINES";
  if ((to === "IN_REPAIR" || to === "COMPLETED") && !ctx.hasMechanic) return "NO_MECHANIC";
  return "OK";
}

/** Lines (labour and parts) can be changed until the customer has approved the estimate. */
export const canEditLines = (s: OrderStatus) => s === "RECEIVED" || s === "DIAGNOSING" || s === "AWAITING_APPROVAL";

/** The customer approves from their private link, only while the estimate is waiting for approval. */
export const canCustomerApprove = (s: OrderStatus) => s === "AWAITING_APPROVAL";
