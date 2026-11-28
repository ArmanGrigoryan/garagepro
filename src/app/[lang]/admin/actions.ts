"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import type { OrderStatus } from "@/lib/rules";
import { ShopError, addLabour, addPart, assignMechanic, convertRequest, declineRequest, moveOrder, removeLabour, removePart } from "@/lib/workshop";

const back = (lang: string, path: string, err?: string) => redirect(`/${lang}/admin${path}${err ? `?err=${err}` : ""}`);

/** Runs a service call; ShopError becomes an error code in the URL so the page can show a translated message. */
async function run(lang: string, path: string, fn: (actor: string) => Promise<unknown>) {
  const user = await requireUser(lang);
  try {
    await fn(user.email);
  } catch (e) {
    if (e instanceof ShopError) redirect(`/${lang}/admin${path}?err=${e.code}${e.detail ? `&sku=${encodeURIComponent(e.detail)}` : ""}`);
    throw e;
  }
  revalidatePath(`/${lang}/admin`, "layout");
  redirect(`/${lang}/admin${path}`);
}

export async function convertAction(lang: string, requestId: string) {
  const user = await requireUser(lang);
  let orderId = "";
  try {
    orderId = (await convertRequest(requestId, user.email)).id;
  } catch (e) {
    if (e instanceof ShopError) return back(lang, "/requests", e.code);
    throw e;
  }
  revalidatePath(`/${lang}/admin`, "layout");
  redirect(`/${lang}/admin/orders/${orderId}`);
}

export async function declineAction(lang: string, requestId: string) {
  await run(lang, "/requests", (a) => declineRequest(requestId, a));
}

export async function moveAction(lang: string, orderId: string, to: OrderStatus) {
  await run(lang, `/orders/${orderId}`, (a) => moveOrder(orderId, to, a));
}

export async function assignAction(lang: string, orderId: string, fd: FormData) {
  const m = String(fd.get("mechanic") ?? "");
  await run(lang, `/orders/${orderId}`, (a) => assignMechanic(orderId, m || null, a));
}

export async function addLabourAction(lang: string, orderId: string, fd: FormData) {
  const desc = String(fd.get("description") ?? "");
  const hours = Number(fd.get("hours"));
  await run(lang, `/orders/${orderId}`, (a) => addLabour(orderId, desc, hours, a));
}

export async function removeLabourAction(lang: string, orderId: string, lineId: string) {
  await run(lang, `/orders/${orderId}`, (a) => removeLabour(lineId, a));
}

export async function addPartAction(lang: string, orderId: string, fd: FormData) {
  const partId = String(fd.get("part") ?? "");
  const qty = Number(fd.get("qty"));
  await run(lang, `/orders/${orderId}`, (a) => addPart(orderId, partId, qty, a));
}

export async function removePartAction(lang: string, orderId: string, lineId: string) {
  await run(lang, `/orders/${orderId}`, (a) => removePart(lineId, a));
}

// ---- Owner-only catalogue, stock and settings ----

export async function savePartAction(lang: string, partId: string, fd: FormData) {
  const user = await requireUser(lang, ["OWNER"]);
  const price = Math.round(Number(fd.get("price")) * 100);
  const stock = Number(fd.get("stock"));
  const low = Number(fd.get("lowAt"));
  if (!Number.isFinite(price) || price < 0 || !Number.isInteger(stock) || stock < 0 || !Number.isInteger(low) || low < 0) return back(lang, "/parts", "INVALID");
  await db.$transaction([
    db.part.update({ where: { id: partId }, data: { priceCents: price, stock, lowStockAt: low } }),
    db.activityLog.create({ data: { actor: user.email, action: "part.updated", entity: "Part", entityId: partId, detail: `price ${price} stock ${stock}` } }),
  ]);
  revalidatePath(`/${lang}/admin`, "layout");
  redirect(`/${lang}/admin/parts`);
}

export async function saveServiceAction(lang: string, serviceId: string, fd: FormData) {
  const user = await requireUser(lang, ["OWNER"]);
  const tenths = Math.round(Number(fd.get("hours")) * 10);
  if (!Number.isFinite(tenths) || tenths < 1 || tenths > 400) return back(lang, "/catalogue", "INVALID");
  await db.$transaction([
    db.serviceItem.update({ where: { id: serviceId }, data: { labourHours: tenths / 10, active: fd.get("active") === "on" } }),
    db.activityLog.create({ data: { actor: user.email, action: "service.updated", entity: "ServiceItem", entityId: serviceId, detail: `${tenths / 10} h` } }),
  ]);
  revalidatePath(`/${lang}`, "layout");
  redirect(`/${lang}/admin/catalogue`);
}

export async function saveSettingsAction(lang: string, fd: FormData) {
  const user = await requireUser(lang, ["OWNER"]);
  const rate = Math.round(Number(fd.get("rate")) * 100);
  const vat = Math.round(Number(fd.get("vat")) * 100);
  const due = Number(fd.get("dueDays"));
  if (!Number.isFinite(rate) || rate < 1 || rate > 100_000 || !Number.isFinite(vat) || vat < 0 || vat > 5000 || !Number.isInteger(due) || due < 0 || due > 60) return back(lang, "/catalogue", "INVALID");
  await db.$transaction([
    db.setting.upsert({ where: { id: 1 }, update: { labourRateCents: rate, vatBp: vat, defaultDueDays: due }, create: { id: 1, labourRateCents: rate, vatBp: vat, defaultDueDays: due } }),
    db.activityLog.create({ data: { actor: user.email, action: "settings.updated", entity: "Setting", entityId: "1", detail: `rate ${rate} vat ${vat}` } }),
  ]);
  revalidatePath(`/${lang}`, "layout");
  redirect(`/${lang}/admin/catalogue`);
}
