import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ShopError, addLabour, addPart, approveByToken, assignMechanic, convertRequest, declineRequest, moveOrder, orderTotals, removeLabour, removePart, requestRepair } from "@/lib/workshop";

// Runs against the demo database (seeded). Stock levels of the parts used here are restored afterwards.
const emailDomain = "@garagepro-test.example";
const id: Record<string, string> = {};
const stock0: Record<string, number> = {};
let counter = 0;
const plus = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

const input = (over: Record<string, unknown> = {}) => {
  counter++;
  return { customerName: "Test Driver", customerEmail: `driver${emailDomain}`, make: "Skoda", model: "Octavia", year: 2018, plate: `T-${counter}${Date.now() % 1000}`, description: "Brakes squeal when stopping", preferredDate: plus(5), locale: "en" as const, ...over };
};
const cleanup = async () => {
  const customers = await db.customer.findMany({ where: { email: { endsWith: emailDomain } }, select: { id: true } });
  const ids = customers.map((c) => c.id);
  const orders = await db.workOrder.findMany({ where: { customerId: { in: ids } }, select: { id: true } });
  await db.invoice.deleteMany({ where: { orderId: { in: orders.map((o) => o.id) } } });
  await db.workOrder.deleteMany({ where: { id: { in: orders.map((o) => o.id) } } });
  await db.request.deleteMany({ where: { customerId: { in: ids } } });
  await db.vehicle.deleteMany({ where: { customerId: { in: ids } } });
  await db.customer.deleteMany({ where: { id: { in: ids } } });
};
/** A converted work order (status RECEIVED). */
const order = async (over: Record<string, unknown> = {}) => convertRequest((await requestRepair(input(over))).id, "test");

beforeAll(async () => {
  for (const sku of ["BRK-PAD-F", "BAT-60AH", "WIPER-SET"]) {
    const p = await db.part.findUniqueOrThrow({ where: { sku } });
    id[sku] = p.id;
    stock0[sku] = p.stock;
  }
  id.dries = (await db.mechanic.findFirstOrThrow({ where: { name: "Dries Claes" } })).id;
  id.brakes = (await db.serviceItem.findUniqueOrThrow({ where: { slug: "brake-pads" } })).id;
  await cleanup();
});
afterAll(async () => {
  await cleanup();
  for (const [sku, stock] of Object.entries(stock0)) await db.part.update({ where: { sku }, data: { stock } });
  await db.$disconnect();
});

describe("repair request", () => {
  it("creates the customer and vehicle and reuses them for a second request", async () => {
    const plate = `R-${Date.now() % 100000}`;
    const a = await requestRepair(input({ plate }));
    const b = await requestRepair(input({ plate, description: "Also check the lights" }));
    expect(a.vehicleId).toBe(b.vehicleId);
    expect(a.customerId).toBe(b.customerId);
    expect((await db.vehicle.findUniqueOrThrow({ where: { id: a.vehicleId } })).plate).toBe(plate.toUpperCase().replace(/\s+/g, ""));
  });
  it("validates plate, year, date, description and the service", async () => {
    await expect(requestRepair(input({ plate: "<b>" }))).rejects.toMatchObject({ code: "BAD_PLATE" });
    await expect(requestRepair(input({ year: 1900 }))).rejects.toMatchObject({ code: "BAD_YEAR" });
    await expect(requestRepair(input({ preferredDate: plus(0) }))).rejects.toMatchObject({ code: "BAD_DATE" });
    await expect(requestRepair(input({ preferredDate: plus(200) }))).rejects.toMatchObject({ code: "BAD_DATE" });
    await expect(requestRepair(input({ description: "x" }))).rejects.toMatchObject({ code: "INVALID" });
    await expect(requestRepair(input({ serviceId: "nope" }))).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("converts to a work order once; the catalogue service pre-fills labour", async () => {
    const r = await requestRepair(input({ serviceId: id.brakes }));
    const o = await convertRequest(r.id, "test");
    expect(o.status).toBe("RECEIVED");
    const labour = await db.workOrderLabour.findMany({ where: { orderId: o.id } });
    expect(labour).toHaveLength(1);
    expect(labour[0].hoursTenths).toBe(20); // 2.0 h
    expect(labour[0].rateCents).toBe(6500);
    await expect(convertRequest(r.id, "test")).rejects.toMatchObject({ code: "BAD_STATE" });
  });
  it("a declined request cannot be converted", async () => {
    const r = await requestRepair(input());
    await declineRequest(r.id, "test");
    await expect(convertRequest(r.id, "test")).rejects.toMatchObject({ code: "BAD_STATE" });
  });
});

describe("parts reservation", () => {
  it("adding a part reserves stock and removing it returns the stock", async () => {
    const o = await order();
    const before = (await db.part.findUniqueOrThrow({ where: { id: id["WIPER-SET"] } })).stock;
    await addPart(o.id, id["WIPER-SET"], 2, "test");
    expect((await db.part.findUniqueOrThrow({ where: { id: id["WIPER-SET"] } })).stock).toBe(before - 2);
    const line = await db.workOrderPart.findFirstOrThrow({ where: { orderId: o.id } });
    expect(line.unitPriceCents).toBe(2290);
    await removePart(line.id, "test");
    expect((await db.part.findUniqueOrThrow({ where: { id: id["WIPER-SET"] } })).stock).toBe(before);
  });
  it("adding the same part twice merges into one line", async () => {
    const o = await order();
    await addPart(o.id, id["WIPER-SET"], 1, "test");
    await addPart(o.id, id["WIPER-SET"], 1, "test");
    const lines = await db.workOrderPart.findMany({ where: { orderId: o.id } });
    expect(lines).toHaveLength(1);
    expect(lines[0].quantity).toBe(2);
  });
  it("rejects more than the stock and leaves the stock untouched", async () => {
    const o = await order();
    await db.part.update({ where: { id: id["BAT-60AH"] }, data: { stock: 1 } });
    await expect(addPart(o.id, id["BAT-60AH"], 2, "test")).rejects.toMatchObject({ code: "OUT_OF_STOCK" });
    expect((await db.part.findUniqueOrThrow({ where: { id: id["BAT-60AH"] } })).stock).toBe(1);
  });
  it("never oversells under simultaneous orders", async () => {
    await db.part.update({ where: { id: id["BAT-60AH"] }, data: { stock: 2 } });
    const orders = await Promise.all([1, 2, 3, 4].map(() => order()));
    const results = await Promise.allSettled(orders.map((o) => addPart(o.id, id["BAT-60AH"], 1, "test")));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    expect((await db.part.findUniqueOrThrow({ where: { id: id["BAT-60AH"] } })).stock).toBe(0);
  });
  it("cancelling an order returns its parts to stock", async () => {
    await db.part.update({ where: { id: id["BRK-PAD-F"] }, data: { stock: 6 } });
    const o = await order();
    await addPart(o.id, id["BRK-PAD-F"], 2, "test");
    expect((await db.part.findUniqueOrThrow({ where: { id: id["BRK-PAD-F"] } })).stock).toBe(4);
    await moveOrder(o.id, "CANCELLED", "test");
    expect((await db.part.findUniqueOrThrow({ where: { id: id["BRK-PAD-F"] } })).stock).toBe(6);
  });
});

describe("estimate and invoice totals", () => {
  it("labour 1.5 h at 65.00 + 2 parts at 22.90 + 21% VAT", async () => {
    const o = await order();
    await addLabour(o.id, "Fit new wipers and check lights", 1.5, "test");
    await addPart(o.id, id["WIPER-SET"], 2, "test");
    // labour 97.50 + parts 45.80 = 143.30 ; VAT 30.093 -> 30.09 ; total 173.39
    expect(await orderTotals(o.id)).toEqual({ labourCents: 9750, partsCents: 4580, subtotalCents: 14330, vatCents: 3009, totalCents: 17339 });
  });
  it("rejects invalid labour lines and editing after approval", async () => {
    const o = await order();
    await expect(addLabour(o.id, "x", 1, "test")).rejects.toMatchObject({ code: "INVALID" });
    await expect(addLabour(o.id, "Valid description", 0, "test")).rejects.toMatchObject({ code: "INVALID" });
    await addLabour(o.id, "Diagnose brakes", 1, "test");
    await assignMechanic(o.id, id.dries, "test");
    for (const s of ["DIAGNOSING", "AWAITING_APPROVAL", "APPROVED"] as const) await moveOrder(o.id, s, "test");
    await expect(addLabour(o.id, "Extra work", 1, "test")).rejects.toMatchObject({ code: "LOCKED" });
    await expect(addPart(o.id, id["WIPER-SET"], 1, "test")).rejects.toMatchObject({ code: "LOCKED" });
    const line = await db.workOrderLabour.findFirstOrThrow({ where: { orderId: o.id } });
    await expect(removeLabour(line.id, "test")).rejects.toMatchObject({ code: "LOCKED" });
  });
});

describe("work order workflow, approval and invoice", () => {
  it("full journey: estimate -> customer approval -> repair -> ready -> completed with an invoice snapshot", async () => {
    const o = await order({ serviceId: id.brakes });
    await addPart(o.id, id["BRK-PAD-F"], 1, "test");
    await expect(moveOrder(o.id, "IN_REPAIR", "test")).rejects.toMatchObject({ code: "BAD_TRANSITION" }); // no skipping
    await moveOrder(o.id, "DIAGNOSING", "test");
    await moveOrder(o.id, "AWAITING_APPROVAL", "test");
    await approveByToken(o.token); // the customer approves from their private link
    expect((await db.workOrder.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("APPROVED");
    await expect(moveOrder(o.id, "IN_REPAIR", "test")).rejects.toMatchObject({ code: "NO_MECHANIC" });
    await assignMechanic(o.id, id.dries, "test");
    for (const s of ["IN_REPAIR", "READY", "COMPLETED"] as const) await moveOrder(o.id, s, "test");
    const inv = await db.invoice.findUniqueOrThrow({ where: { orderId: o.id } });
    // labour 2.0 h x 65.00 = 130.00 ; parts 54.90 ; subtotal 184.90 ; VAT 38.83 ; total 223.73
    expect([inv.labourCents, inv.partsCents, inv.subtotalCents, inv.vatCents, inv.totalCents]).toEqual([13000, 5490, 18490, 3883, 22373]);
    await expect(moveOrder(o.id, "CANCELLED", "test")).rejects.toMatchObject({ code: "BAD_TRANSITION" });
  });
  it("an estimate needs lines before it can wait for approval", async () => {
    const o = await order();
    await moveOrder(o.id, "DIAGNOSING", "test");
    await expect(moveOrder(o.id, "AWAITING_APPROVAL", "test")).rejects.toMatchObject({ code: "NO_LINES" });
  });
  it("a customer can only approve while the estimate waits for approval", async () => {
    const o = await order();
    await expect(approveByToken(o.token)).rejects.toMatchObject({ code: "BAD_STATE" });
    await expect(approveByToken("not-a-token")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("cannot cancel once repair has started", async () => {
    const o = await order({ serviceId: id.brakes });
    await assignMechanic(o.id, id.dries, "test");
    for (const s of ["DIAGNOSING", "AWAITING_APPROVAL", "APPROVED", "IN_REPAIR"] as const) await moveOrder(o.id, s, "test");
    await expect(moveOrder(o.id, "CANCELLED", "test")).rejects.toBeInstanceOf(ShopError);
  });
});
