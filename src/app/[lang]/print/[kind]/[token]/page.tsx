import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../../dictionaries";
import { PrintButton } from "./PrintButton";
import { db } from "@/lib/db";
import { maskPlate, totals } from "@/lib/rules";
import { getSettings } from "@/lib/workshop";
import { formatPrice } from "@/lib/site";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function Print({ params }: PageProps<"/[lang]/print/[kind]/[token]">) {
  const { lang, kind, token } = await params;
  if (!hasLocale(lang) || (kind !== "estimate" && kind !== "invoice")) notFound();
  const d = await getDictionary(lang);
  const p = d.admin.print;
  const order = await db.workOrder.findUnique({ where: { token }, include: { customer: true, vehicle: true, labour: true, parts: { include: { part: true } }, invoice: true } });
  if (!order) notFound();
  if (kind === "invoice" && !order.invoice) notFound();
  const settings = await getSettings();
  const t = order.invoice ?? totals(order.labour, order.parts, settings.vatBp);
  const number = kind === "invoice" ? `INV-${order.invoice!.invoiceNo}` : `EST-${order.orderNo}`;
  const date = (kind === "invoice" ? order.invoice!.issuedAt : order.createdAt).toISOString().slice(0, 10);
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <div className="no-print mb-6"><PrintButton label={p.print} /></div>
      <h1 className="text-4xl font-bold">{kind === "invoice" ? p.invoiceTitle : p.estimateTitle}</h1>
      <p className="mt-1 text-sm font-semibold text-danger">{p.demo}</p>
      <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
        <dt className="text-muted">{p.number}</dt><dd>{number}</dd>
        <dt className="text-muted">{p.date}</dt><dd>{date}</dd>
        <dt className="text-muted">{p.customer}</dt><dd>{order.customer.name}</dd>
        <dt className="text-muted">{p.vehicle}</dt><dd>{order.vehicle.make} {order.vehicle.model} ({order.vehicle.year}) · <span className="font-mono">{maskPlate(order.vehicle.plate)}</span></dd>
      </dl>
      <table className="mt-6 w-full text-left text-sm">
        <thead><tr className="border-b-2 border-ink"><th className="py-2">&nbsp;</th><th className="py-2 text-right">{p.qty}</th><th className="py-2 text-right">{p.unit}</th><th className="py-2 text-right">{p.amount}</th></tr></thead>
        <tbody>
          {order.labour.map((l) => (
            <tr key={l.id} className="border-b border-line"><td className="py-2">{p.labour}: {l.description}</td><td className="py-2 text-right">{l.hoursTenths / 10} {d.services.hours}</td><td className="py-2 text-right">{formatPrice(l.rateCents, lang)}</td><td className="py-2 text-right">{formatPrice(Math.round((l.hoursTenths * l.rateCents) / 10), lang)}</td></tr>
          ))}
          {order.parts.map((x) => (
            <tr key={x.id} className="border-b border-line"><td className="py-2">{p.parts}: {x.part.name}</td><td className="py-2 text-right">{x.quantity}</td><td className="py-2 text-right">{formatPrice(x.unitPriceCents, lang)}</td><td className="py-2 text-right">{formatPrice(x.quantity * x.unitPriceCents, lang)}</td></tr>
          ))}
        </tbody>
        <tfoot>
          <tr><td colSpan={3} className="pt-3 text-right">{d.status.subtotal}</td><td className="pt-3 text-right">{formatPrice(t.subtotalCents, lang)}</td></tr>
          <tr><td colSpan={3} className="text-right">{p.vatLine}</td><td className="text-right">{formatPrice(t.vatCents, lang)}</td></tr>
          <tr className="font-bold"><td colSpan={3} className="text-right">{d.status.total}</td><td className="text-right">{formatPrice(t.totalCents, lang)}</td></tr>
        </tfoot>
      </table>
    </div>
  );
}
