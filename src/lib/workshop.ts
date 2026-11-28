import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { canCustomerApprove, canEditLines, checkMove, totals, validPlate, validYear, type OrderStatus } from "@/lib/rules";

export class ShopError extends Error {
  constructor(
    public code: "INVALID" | "NOT_FOUND" | "BAD_DATE" | "BAD_PLATE" | "BAD_YEAR" | "BAD_STATE" | "BAD_TRANSITION" | "NO_LINES" | "NO_MECHANIC" | "LOCKED" | "OUT_OF_STOCK" | "FORBIDDEN",
    public detail?: string,
  ) {
    super(code);
  }
}

const todayStr = () => new Date().toISOString().slice(0, 10);
const dayDate = (d: string) => new Date(`${d}T00:00:00.000Z`);
const addDays = (d: string, n: number) => new Date(dayDate(d).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const normPlate = (p: string) => p.trim().toUpperCase().replace(/\s+/g, "");

export async function getSettings() {
  return (await db.setting.findUnique({ where: { id: 1 } })) ?? { id: 1, labourRateCents: 6500, vatBp: 2100, defaultDueDays: 3 };
}

export const requestInput = z.object({
  customerName: z.string().trim().min(2).max(80),
  customerEmail: z.string().trim().email().max(120),
  customerPhone: z.string().trim().max(30).optional(),
  make: z.string().trim().min(2).max(40),
  model: z.string().trim().min(1).max(40),
  year: z.number().int(),
  plate: z.string().trim(),
  serviceId: z.string().optional(),
  description: z.string().trim().min(5).max(500),
  preferredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  locale: z.enum(["en", "nl", "fr"]).default("en"),
});

/** A customer's repair or quote request for a vehicle. Creates (or reuses) the customer and the vehicle. */
export async function requestRepair(raw: unknown, today = todayStr()) {
  const parsed = requestInput.safeParse(raw);
  if (!parsed.success) throw new ShopError("INVALID");
  const i = parsed.data;
  if (!validPlate(i.plate)) throw new ShopError("BAD_PLATE");
  if (!validYear(i.year, new Date(`${today}T00:00:00Z`).getUTCFullYear())) throw new ShopError("BAD_YEAR");
  if (i.preferredDate <= today || i.preferredDate > addDays(today, 90)) throw new ShopError("BAD_DATE");
  if (i.serviceId && !(await db.serviceItem.findFirst({ where: { id: i.serviceId, active: true } }))) throw new ShopError("NOT_FOUND");
  const token = randomBytes(18).toString("base64url");

  return db.$transaction(async (tx) => {
    const customer = await tx.customer.upsert({
      where: { email: i.customerEmail.toLowerCase() },
      update: { name: i.customerName, phone: i.customerPhone },
      create: { name: i.customerName, email: i.customerEmail.toLowerCase(), phone: i.customerPhone },
    });
    const plate = normPlate(i.plate);
    const vehicle = await tx.vehicle.upsert({
      where: { customerId_plate: { customerId: customer.id, plate } },
      update: { make: i.make, model: i.model, year: i.year },
      create: { customerId: customer.id, plate, make: i.make, model: i.model, year: i.year },
    });
    const req = await tx.request.create({ data: { token, customerId: customer.id, vehicleId: vehicle.id, serviceId: i.serviceId || null, description: i.description, preferredDate: dayDate(i.preferredDate), locale: i.locale } });
    await tx.activityLog.create({ data: { actor: "customer", action: "request.created", entity: "Request", entityId: req.id, detail: `#${req.requestNo} ${i.make} ${i.model}` } });
    return req;
  });
}

/** Staff converts a request into a work order (RECEIVED). If the request names a catalogue service, its labour is pre-filled. */
export async function convertRequest(requestId: string, actor: string) {
  const settings = await getSettings();
  return db.$transaction(async (tx) => {
    const r = await tx.request.findUnique({ where: { id: requestId }, include: { service: true } });
    if (!r) throw new ShopError("NOT_FOUND");
    if (r.status !== "NEW") throw new ShopError("BAD_STATE");
    const order = await tx.workOrder.create({
      data: {
        token: randomBytes(18).toString("base64url"), requestId: r.id, customerId: r.customerId, vehicleId: r.vehicleId,
        summary: r.service ? r.service.nameEn : r.description.slice(0, 80), dueDate: dayDate(addDays(todayStr(), settings.defaultDueDays)),
        ...(r.service ? { labour: { create: { description: r.service.nameEn, hoursTenths: Math.round(Number(r.service.labourHours) * 10), rateCents: settings.labourRateCents } } } : {}),
      },
    });
    await tx.request.update({ where: { id: r.id }, data: { status: "CONVERTED" } });
    await tx.activityLog.create({ data: { actor, action: "request.converted", entity: "WorkOrder", entityId: order.id, detail: `#${order.orderNo} from request #${r.requestNo}` } });
    return order;
  });
}

export async function declineRequest(requestId: string, actor: string) {
  const r = await db.request.findUnique({ where: { id: requestId } });
  if (!r) throw new ShopError("NOT_FOUND");
  if (r.status !== "NEW") throw new ShopError("BAD_STATE");
  await db.$transaction([
    db.request.update({ where: { id: requestId }, data: { status: "DECLINED" } }),
    db.activityLog.create({ data: { actor, action: "request.declined", entity: "Request", entityId: requestId } }),
  ]);
}

async function editableOrder(tx: Pick<typeof db, "workOrder">, orderId: string) {
  const o = await tx.workOrder.findUnique({ where: { id: orderId } });
  if (!o) throw new ShopError("NOT_FOUND");
  if (!canEditLines(o.status as OrderStatus)) throw new ShopError("LOCKED");
  return o;
}

export async function addLabour(orderId: string, description: string, hours: number, actor: string) {
  const tenths = Math.round(hours * 10);
  const d = description.trim();
  if (d.length < 2 || d.length > 120 || !Number.isFinite(hours) || tenths < 1 || tenths > 400) throw new ShopError("INVALID");
  const settings = await getSettings();
  await db.$transaction(async (tx) => {
    await editableOrder(tx, orderId);
    await tx.workOrderLabour.create({ data: { orderId, description: d, hoursTenths: tenths, rateCents: settings.labourRateCents } });
    await tx.activityLog.create({ data: { actor, action: "order.labour_added", entity: "WorkOrder", entityId: orderId, detail: `${d} ${tenths / 10} h` } });
  });
}

export async function removeLabour(lineId: string, actor: string) {
  await db.$transaction(async (tx) => {
    const line = await tx.workOrderLabour.findUnique({ where: { id: lineId } });
    if (!line) throw new ShopError("NOT_FOUND");
    await editableOrder(tx, line.orderId);
    await tx.workOrderLabour.delete({ where: { id: lineId } });
    await tx.activityLog.create({ data: { actor, action: "order.labour_removed", entity: "WorkOrder", entityId: line.orderId, detail: line.description } });
  });
}

/** Adds parts to an order and reserves them: stock is decremented atomically, so the same part can never be promised twice. */
export async function addPart(orderId: string, partId: string, quantity: number, actor: string) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) throw new ShopError("INVALID");
  await db.$transaction(async (tx) => {
    await editableOrder(tx, orderId);
    const part = await tx.part.findUnique({ where: { id: partId } });
    if (!part) throw new ShopError("NOT_FOUND");
    const res = await tx.part.updateMany({ where: { id: partId, stock: { gte: quantity } }, data: { stock: { decrement: quantity } } });
    if (res.count === 0) throw new ShopError("OUT_OF_STOCK", part.sku);
    const existing = await tx.workOrderPart.findFirst({ where: { orderId, partId } });
    if (existing) await tx.workOrderPart.update({ where: { id: existing.id }, data: { quantity: { increment: quantity } } });
    else await tx.workOrderPart.create({ data: { orderId, partId, quantity, unitPriceCents: part.priceCents } });
    await tx.activityLog.create({ data: { actor, action: "order.part_added", entity: "WorkOrder", entityId: orderId, detail: `${quantity} x ${part.sku}` } });
  });
}

export async function removePart(lineId: string, actor: string) {
  await db.$transaction(async (tx) => {
    const line = await tx.workOrderPart.findUnique({ where: { id: lineId }, include: { part: true } });
    if (!line) throw new ShopError("NOT_FOUND");
    await editableOrder(tx, line.orderId);
    await tx.part.update({ where: { id: line.partId }, data: { stock: { increment: line.quantity } } });
    await tx.workOrderPart.delete({ where: { id: lineId } });
    await tx.activityLog.create({ data: { actor, action: "order.part_removed", entity: "WorkOrder", entityId: line.orderId, detail: `${line.quantity} x ${line.part.sku}` } });
  });
}

export async function assignMechanic(orderId: string, mechanicId: string | null, actor: string) {
  const o = await db.workOrder.findUnique({ where: { id: orderId } });
  if (!o) throw new ShopError("NOT_FOUND");
  if (o.status === "COMPLETED" || o.status === "CANCELLED") throw new ShopError("BAD_STATE");
  if (mechanicId && !(await db.mechanic.findFirst({ where: { id: mechanicId, active: true } }))) throw new ShopError("NOT_FOUND");
  await db.$transaction([
    db.workOrder.update({ where: { id: orderId }, data: { mechanicId } }),
    db.activityLog.create({ data: { actor, action: "order.mechanic_set", entity: "WorkOrder", entityId: orderId, detail: mechanicId ?? "none" } }),
  ]);
}

export async function orderTotals(orderId: string) {
  const [o, settings] = await Promise.all([db.workOrder.findUnique({ where: { id: orderId }, include: { labour: true, parts: true } }), getSettings()]);
  if (!o) throw new ShopError("NOT_FOUND");
  return totals(o.labour, o.parts, settings.vatBp);
}

/** Moves a work order one step. Completing it issues the (demo) invoice; cancelling returns reserved parts to stock. */
export async function moveOrder(orderId: string, to: OrderStatus, actor: string) {
  const settings = await getSettings();
  return db.$transaction(async (tx) => {
    const o = await tx.workOrder.findUnique({ where: { id: orderId }, include: { labour: true, parts: true } });
    if (!o) throw new ShopError("NOT_FOUND");
    const check = checkMove(o.status as OrderStatus, to, { hasLines: o.labour.length + o.parts.length > 0, hasMechanic: o.mechanicId != null });
    if (check !== "OK") throw new ShopError(check);
    if (to === "CANCELLED") for (const p of o.parts) await tx.part.update({ where: { id: p.partId }, data: { stock: { increment: p.quantity } } });
    const updated = await tx.workOrder.update({ where: { id: orderId }, data: { status: to, ...(to === "APPROVED" ? { approvedAt: new Date() } : {}), ...(to === "COMPLETED" ? { completedAt: new Date() } : {}) } });
    if (to === "COMPLETED") {
      const t = totals(o.labour, o.parts, settings.vatBp);
      await tx.invoice.create({ data: { orderId, labourCents: t.labourCents, partsCents: t.partsCents, subtotalCents: t.subtotalCents, vatCents: t.vatCents, totalCents: t.totalCents } });
    }
    await tx.activityLog.create({ data: { actor, action: `order.${to.toLowerCase()}`, entity: "WorkOrder", entityId: orderId, detail: `#${o.orderNo} ${o.status} -> ${to}` } });
    return updated;
  });
}

/** The customer approves the estimate from their private link. */
export async function approveByToken(token: string) {
  const o = await db.workOrder.findUnique({ where: { token } });
  if (!o) throw new ShopError("NOT_FOUND");
  if (!canCustomerApprove(o.status as OrderStatus)) throw new ShopError("BAD_STATE");
  return moveOrder(o.id, "APPROVED", "customer");
}
