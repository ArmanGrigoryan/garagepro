import "dotenv/config";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL }) });

const services = [
  { slug: "oil-service", sortOrder: 1, labourHours: 1.0, nameEn: "Oil and filter service", nameNl: "Olie- en filterbeurt", nameFr: "Vidange huile et filtre", descEn: "Engine oil and oil filter change with a short safety check.", descNl: "Motorolie en oliefilter vervangen met een korte veiligheidscontrole.", descFr: "Changement d'huile moteur et de filtre avec un court contrôle de sécurité." },
  { slug: "brake-pads", sortOrder: 2, labourHours: 2.0, nameEn: "Front brake pads", nameNl: "Remblokken vooraan", nameFr: "Plaquettes de frein avant", descEn: "Replace front brake pads and check discs.", descNl: "Remblokken vooraan vervangen en schijven controleren.", descFr: "Remplacement des plaquettes avant et contrôle des disques." },
  { slug: "inspection-prep", sortOrder: 3, labourHours: 1.5, nameEn: "Inspection preparation", nameNl: "Keuringsvoorbereiding", nameFr: "Préparation au contrôle technique", descEn: "Pre-inspection check of lights, brakes, tyres and emissions.", descNl: "Controle van verlichting, remmen, banden en uitstoot vóór de keuring.", descFr: "Contrôle préalable des feux, freins, pneus et émissions." },
  { slug: "tyre-swap", sortOrder: 4, labourHours: 1.0, nameEn: "Seasonal tyre swap", nameNl: "Seizoensbanden wisselen", nameFr: "Changement de pneus saisonnier", descEn: "Swap and balance four wheels.", descNl: "Vier wielen wisselen en balanceren.", descFr: "Permutation et équilibrage de quatre roues." },
  { slug: "battery", sortOrder: 5, labourHours: 0.5, nameEn: "Battery test and replacement", nameNl: "Batterij testen en vervangen", nameFr: "Test et remplacement de batterie", descEn: "Test the battery and replace it if needed.", descNl: "Batterij testen en indien nodig vervangen.", descFr: "Test de la batterie et remplacement si nécessaire." },
  { slug: "diagnostics", sortOrder: 6, labourHours: 1.0, nameEn: "Fault diagnosis", nameNl: "Storingsdiagnose", nameFr: "Diagnostic de panne", descEn: "Read fault codes and diagnose warning lights.", descNl: "Foutcodes uitlezen en waarschuwingslampjes diagnosticeren.", descFr: "Lecture des codes défaut et diagnostic des voyants." },
];
const parts = [
  { sku: "OIL-5W30-5L", name: "Engine oil 5W-30 (5 L)", priceCents: 4290, stock: 14, lowStockAt: 4 },
  { sku: "FLT-OIL-STD", name: "Oil filter (standard)", priceCents: 1190, stock: 22, lowStockAt: 6 },
  { sku: "BRK-PAD-F", name: "Front brake pad set", priceCents: 5490, stock: 6, lowStockAt: 3 },
  { sku: "BRK-DISC-F", name: "Front brake disc (pair)", priceCents: 11990, stock: 3, lowStockAt: 2 },
  { sku: "WIPER-SET", name: "Wiper blade set", priceCents: 2290, stock: 10, lowStockAt: 3 },
  { sku: "BAT-60AH", name: "Battery 60 Ah", priceCents: 10990, stock: 2, lowStockAt: 2 },
  { sku: "FLT-AIR", name: "Air filter", priceCents: 1890, stock: 9, lowStockAt: 3 },
  { sku: "SPK-PLUG-4", name: "Spark plug set (4)", priceCents: 3290, stock: 5, lowStockAt: 2 },
];
const customers = [
  { name: "Pieter Janssens", vehicles: [{ make: "Volkswagen", model: "Golf", year: 2017, plate: "1-ABC-123" }] },
  { name: "Amina Bouzid", vehicles: [{ make: "Renault", model: "Clio", year: 2020, plate: "1-DEF-456" }] },
  { name: "Wim De Smet", vehicles: [{ make: "Ford", model: "Focus", year: 2014, plate: "1-GHI-789" }, { make: "Peugeot", model: "208", year: 2021, plate: "1-JKL-012" }] },
  { name: "Lies Maes", vehicles: [{ make: "Toyota", model: "Yaris", year: 2019, plate: "1-MNO-345" }] },
];

const iso = (d: Date) => d.toISOString().slice(0, 10);

async function main() {
  await db.activityLog.deleteMany();
  await db.invoice.deleteMany();
  await db.workOrderPart.deleteMany();
  await db.workOrderLabour.deleteMany();
  await db.workOrder.deleteMany();
  await db.request.deleteMany();
  await db.vehicle.deleteMany();
  await db.customer.deleteMany();
  await db.part.deleteMany();
  await db.serviceItem.deleteMany();
  await db.mechanic.deleteMany();
  await db.setting.deleteMany();
  await db.user.deleteMany();

  const hash = await bcrypt.hash("demo1234", 10);
  await db.user.create({ data: { email: "owner@garagepro.demo", name: "Demo Owner", passwordHash: hash, role: "OWNER" } });
  const driesUser = await db.user.create({ data: { email: "mechanic@garagepro.demo", name: "Dries Claes", passwordHash: hash, role: "STAFF" } });
  await db.setting.create({ data: { id: 1 } });

  const mech: Awaited<ReturnType<typeof db.mechanic.create>>[] = [];
  for (const [i, n] of ["Dries Claes", "Samira El Idrissi", "Wout Peeters"].entries()) mech.push(await db.mechanic.create({ data: { name: n, userId: i === 0 ? driesUser.id : null } }));
  const sv: Awaited<ReturnType<typeof db.serviceItem.create>>[] = [];
  for (const s of services) sv.push(await db.serviceItem.create({ data: s }));
  const pt: Awaited<ReturnType<typeof db.part.create>>[] = [];
  for (const p of parts) pt.push(await db.part.create({ data: p }));
  const cu: Awaited<ReturnType<typeof db.customer.create>>[] = [];
  const ve: Awaited<ReturnType<typeof db.vehicle.create>>[] = [];
  for (const [i, c] of customers.entries()) {
    const row = await db.customer.create({ data: { name: c.name, email: `demo.driver${i + 1}@example.com` } });
    cu.push(row);
    for (const v of c.vehicles) ve.push(await db.vehicle.create({ data: { customerId: row.id, ...v } }));
  }

  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  const day = (n: number) => new Date(today.getTime() + n * 86_400_000);
  const rate = 6500;
  const make = async (vIdx: number, svc: number, status: "RECEIVED" | "DIAGNOSING" | "AWAITING_APPROVAL" | "APPROVED" | "IN_REPAIR" | "READY" | "COMPLETED", due: number, mechIdx: number | null, partIdx: number[]) => {
    const v = ve[vIdx];
    const order = await db.workOrder.create({ data: {
      token: randomBytes(18).toString("base64url"), status, customerId: v.customerId, vehicleId: v.id, mechanicId: mechIdx == null ? null : mech[mechIdx].id,
      summary: services[svc].nameEn, dueDate: day(due), approvedAt: ["APPROVED", "IN_REPAIR", "READY", "COMPLETED"].includes(status) ? day(due - 2) : null, completedAt: status === "COMPLETED" ? day(due) : null,
      labour: { create: { description: services[svc].nameEn, hoursTenths: Math.round(services[svc].labourHours * 10), rateCents: rate } },
      parts: { create: partIdx.map((i) => ({ partId: pt[i].id, quantity: 1, unitPriceCents: parts[i].priceCents })) },
    } });
    if (status === "COMPLETED") {
      const labour = Math.round((Math.round(services[svc].labourHours * 10) * rate) / 10);
      const partsC = partIdx.reduce((s, i) => s + parts[i].priceCents, 0);
      const sub = labour + partsC, vat = Math.round((sub * 2100) / 10000);
      await db.invoice.create({ data: { orderId: order.id, labourCents: labour, partsCents: partsC, subtotalCents: sub, vatCents: vat, totalCents: sub + vat } });
    }
    return order;
  };
  await make(0, 0, "COMPLETED", -6, 0, [0, 1]);
  await make(1, 1, "COMPLETED", -3, 1, [2]);
  await make(2, 2, "IN_REPAIR", -2, 2, [4]); // overdue
  await make(3, 4, "IN_REPAIR", 1, 0, [5]);
  await make(4, 1, "APPROVED", 2, null, [2, 3]);
  await make(1, 5, "AWAITING_APPROVAL", 3, 1, []);
  await make(0, 3, "DIAGNOSING", 3, null, []);
  await make(3, 0, "READY", 0, 1, [0, 1]);

  // Open requests waiting for the front desk.
  for (const [vi, si, desc, pref] of [[0, 3, "Winter tyres please, car is in the garage for the first time.", 7], [2, null, "Warning light on the dashboard stays on after starting.", 5]] as const) {
    const v = ve[vi];
    await db.request.create({ data: { token: randomBytes(18).toString("base64url"), customerId: v.customerId, vehicleId: v.id, serviceId: si == null ? null : sv[si].id, description: desc, preferredDate: day(pref) } });
  }
  console.log(`Seeded: ${sv.length} services, ${pt.length} parts, ${mech.length} mechanics, ${cu.length} customers, ${ve.length} vehicles, 8 work orders, 2 open requests. Logins: owner@garagepro.demo / mechanic@garagepro.demo, password demo1234 (today ${iso(today)})`);
}

main().finally(() => db.$disconnect());
