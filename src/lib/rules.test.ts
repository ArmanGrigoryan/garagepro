import { describe, expect, it } from "vitest";
import { canCustomerApprove, canEditLines, checkMove, isOverdue, labourLineCents, maskPlate, nextStatus, partsAlert, totals, validPlate, validYear } from "./rules";

describe("labour and totals", () => {
  it("labour: 1.5 h at 65.00 = 97.50", () => expect(labourLineCents(15, 6500)).toBe(9750));
  it("rounds odd cents to whole cents", () => expect(labourLineCents(7, 6333)).toBe(Math.round((7 * 6333) / 10)));
  it("totals: labour + parts, 21% VAT on the subtotal", () => {
    // labour 1.5 h x 65.00 = 97.50 ; parts 2 x 24.99 = 49.98 ; subtotal 147.48 ; VAT 30.97 (30.9708) ; total 178.45
    const t = totals([{ hoursTenths: 15, rateCents: 6500 }], [{ quantity: 2, unitPriceCents: 2499 }], 2100);
    expect(t).toEqual({ labourCents: 9750, partsCents: 4998, subtotalCents: 14748, vatCents: 3097, totalCents: 17845 });
  });
  it("an empty estimate is zero", () => expect(totals([], [], 2100).totalCents).toBe(0));
  it("VAT is calculated once on the subtotal, not per line", () => {
    const lines = [{ quantity: 1, unitPriceCents: 333 }, { quantity: 1, unitPriceCents: 333 }, { quantity: 1, unitPriceCents: 333 }];
    expect(totals([], lines, 2100).vatCents).toBe(Math.round((999 * 2100) / 10_000)); // 210, not 3 x 70
  });
});

describe("plates, years and alerts", () => {
  it("shows only the last two characters of a plate", () => {
    expect(maskPlate("1-ABC-234")).toBe("••••34");
    expect(maskPlate("AB")).toBe("••");
    expect(maskPlate("ABCDEFGH")).toBe("••••GH");
    expect(maskPlate("1-ABC-234")).not.toContain("ABC");
  });
  it("validates plates and years", () => {
    expect(validPlate("1-ABC-234")).toBe(true);
    expect(validPlate("<x>")).toBe(false);
    expect(validPlate("A")).toBe(false);
    expect(validYear(2019, 2030)).toBe(true);
    expect(validYear(1950, 2030)).toBe(false);
    expect(validYear(2032, 2030)).toBe(false);
  });
  it("parts alert at or below the low-stock level", () => {
    expect(partsAlert(3, 3)).toBe(true);
    expect(partsAlert(4, 3)).toBe(false);
    expect(partsAlert(0, 0)).toBe(true);
  });
});

describe("overdue work", () => {
  it("open jobs past their due date are overdue", () => {
    expect(isOverdue("2030-01-07", "IN_REPAIR", "2030-01-08")).toBe(true);
    expect(isOverdue("2030-01-08", "IN_REPAIR", "2030-01-08")).toBe(false);
  });
  it("finished or cancelled jobs are never overdue", () => {
    expect(isOverdue("2030-01-01", "COMPLETED", "2030-01-08")).toBe(false);
    expect(isOverdue("2030-01-01", "CANCELLED", "2030-01-08")).toBe(false);
  });
});

describe("work order workflow", () => {
  const ok = { hasLines: true, hasMechanic: true };
  it("moves one step at a time", () => {
    expect(nextStatus("RECEIVED")).toBe("DIAGNOSING");
    expect(nextStatus("DIAGNOSING")).toBe("AWAITING_APPROVAL");
    expect(nextStatus("AWAITING_APPROVAL")).toBe("APPROVED");
    expect(nextStatus("APPROVED")).toBe("IN_REPAIR");
    expect(nextStatus("IN_REPAIR")).toBe("READY");
    expect(nextStatus("READY")).toBe("COMPLETED");
    expect(nextStatus("COMPLETED")).toBeNull();
    expect(checkMove("RECEIVED", "IN_REPAIR", ok)).toBe("BAD_TRANSITION");
    expect(checkMove("COMPLETED", "RECEIVED", ok)).toBe("BAD_TRANSITION");
  });
  it("an estimate needs lines, repair needs a mechanic", () => {
    expect(checkMove("DIAGNOSING", "AWAITING_APPROVAL", { hasLines: false, hasMechanic: true })).toBe("NO_LINES");
    expect(checkMove("DIAGNOSING", "AWAITING_APPROVAL", ok)).toBe("OK");
    expect(checkMove("APPROVED", "IN_REPAIR", { hasLines: true, hasMechanic: false })).toBe("NO_MECHANIC");
    expect(checkMove("READY", "COMPLETED", { hasLines: true, hasMechanic: false })).toBe("NO_MECHANIC");
  });
  it("cancelling is only possible before repair starts", () => {
    expect(checkMove("APPROVED", "CANCELLED", ok)).toBe("OK");
    expect(checkMove("IN_REPAIR", "CANCELLED", ok)).toBe("BAD_TRANSITION");
    expect(checkMove("COMPLETED", "CANCELLED", ok)).toBe("BAD_TRANSITION");
  });
  it("lines are editable until approval; the customer can approve only when waiting", () => {
    expect(canEditLines("DIAGNOSING")).toBe(true);
    expect(canEditLines("AWAITING_APPROVAL")).toBe(true);
    expect(canEditLines("APPROVED")).toBe(false);
    expect(canCustomerApprove("AWAITING_APPROVAL")).toBe(true);
    expect(canCustomerApprove("DIAGNOSING")).toBe(false);
  });
});
