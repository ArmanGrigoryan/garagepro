import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { AutoRefresh } from "@/components/AutoRefresh";
import { db } from "@/lib/db";
import { FLOW, maskPlate, canCustomerApprove, type OrderStatus } from "@/lib/rules";
import { ShopError, approveByToken, getSettings } from "@/lib/workshop";
import { totals } from "@/lib/rules";
import { formatPrice } from "@/lib/site";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function Job({ params, searchParams }: PageProps<"/[lang]/job/[token]">) {
  const { lang, token } = await params;
  if (!hasLocale(lang)) notFound();
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const t = d.status;

  const order = await db.workOrder.findUnique({
    where: { token },
    include: { customer: true, vehicle: true, mechanic: true, labour: true, parts: { include: { part: true } }, invoice: true },
  });

  if (!order) {
    const req = await db.request.findUnique({ where: { token }, include: { customer: true, vehicle: true, service: true, order: true } });
    if (!req) notFound();
    if (req.order) redirect(`/${lang}/job/${req.order.token}`);
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <AutoRefresh seconds={10} />
        <h1 className="text-4xl font-bold">{t.title}</h1>
        {sp.new && <p className="mt-3 text-lg" role="status">{t.thanks.replace("{name}", req.customer.name)}</p>}
        <div className="card mt-6 grid gap-2">
          <p><strong>{t.requestNo} #{req.requestNo}</strong> · {t.request[req.status]}</p>
          <p>{t.vehicle}: {req.vehicle.make} {req.vehicle.model} ({req.vehicle.year})</p>
          <p>{t.reg}: <span className="font-mono">{maskPlate(req.vehicle.plate)}</span></p>
          <p className="text-muted">{req.description}</p>
        </div>
        <p className="mt-6 text-sm text-muted">{t.keep} <span className="break-all font-mono">/{lang}/job/{token}</span></p>
        <p className="mt-1 text-sm text-muted">{t.emailNote}</p>
      </div>
    );
  }

  const settings = await getSettings();
  const tot = order.invoice
    ? { labourCents: order.invoice.labourCents, partsCents: order.invoice.partsCents, subtotalCents: order.invoice.subtotalCents, vatCents: order.invoice.vatCents, totalCents: order.invoice.totalCents }
    : totals(order.labour, order.parts, settings.vatBp);
  const status = order.status as OrderStatus;
  const idx = FLOW.indexOf(status as (typeof FLOW)[number]);
  const hasLines = order.labour.length + order.parts.length > 0;

  async function approve() {
    "use server";
    try {
      await approveByToken(token);
    } catch (e) {
      if (!(e instanceof ShopError)) throw e;
    }
    redirect(`/${lang}/job/${token}`);
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <AutoRefresh seconds={10} />
      <h1 className="text-4xl font-bold">{t.title}</h1>
      {sp.new && <p className="mt-3 text-lg" role="status">{t.thanks.replace("{name}", order.customer.name)}</p>}
      <div className="card mt-6 grid gap-1">
        <p><strong>{t.orderNo} #{order.orderNo}</strong></p>
        <p>{t.vehicle}: {order.vehicle.make} {order.vehicle.model} ({order.vehicle.year}) · {t.reg}: <span className="font-mono">{maskPlate(order.vehicle.plate)}</span></p>
        <p>{t.summary}: {order.summary}</p>
        <p>{t.mechanic}: {order.mechanic?.name ?? t.unassigned}</p>
        <p>{t.due}: <time dateTime={order.dueDate.toISOString().slice(0, 10)}>{order.dueDate.toISOString().slice(0, 10)}</time></p>
      </div>

      <section className="mt-6" aria-label={t.progress}>
        <h2 className="text-xl font-bold">{t.progress}</h2>
        {status === "CANCELLED" ? (
          <p className="mt-2 font-semibold text-danger" data-testid="order-status">{t.order.CANCELLED}</p>
        ) : (
          <ol className="mt-3 grid gap-2">
            {FLOW.map((s, i) => (
              <li key={s} className={`flex items-center gap-3 rounded border px-3 py-2 ${i === idx ? "border-brass bg-white font-bold" : "border-line"} ${i > idx ? "text-muted" : ""}`} aria-current={i === idx ? "step" : undefined}>
                <span aria-hidden>{i < idx ? "✓" : i === idx ? "●" : "○"}</span>
                <span data-testid={i === idx ? "order-status" : undefined}>{t.order[s]}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-bold">{order.invoice ? t.invoice : t.estimate}</h2>
        {!hasLines ? (
          <p className="mt-2 text-muted">{t.noLines}</p>
        ) : (
          <div className="card mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{t.estimate}</caption>
              <tbody>
                {order.labour.map((l) => (
                  <tr key={l.id} className="border-b border-line"><th scope="row" className="py-2 pr-2 font-normal">{t.labour}: {l.description} ({l.hoursTenths / 10} {d.services.hours})</th><td className="py-2 text-right">{formatPrice(Math.round((l.hoursTenths * l.rateCents) / 10), lang)}</td></tr>
                ))}
                {order.parts.map((p) => (
                  <tr key={p.id} className="border-b border-line"><th scope="row" className="py-2 pr-2 font-normal">{t.parts}: {p.part.name} × {p.quantity}</th><td className="py-2 text-right">{formatPrice(p.quantity * p.unitPriceCents, lang)}</td></tr>
                ))}
                <tr><th scope="row" className="pt-3 font-normal">{t.subtotal}</th><td className="pt-3 text-right">{formatPrice(tot.subtotalCents, lang)}</td></tr>
                <tr><th scope="row" className="font-normal">{t.vat}</th><td className="text-right">{formatPrice(tot.vatCents, lang)}</td></tr>
                <tr className="font-bold"><th scope="row">{t.total}</th><td className="text-right" data-testid="job-total">{formatPrice(tot.totalCents, lang)}</td></tr>
              </tbody>
            </table>
          </div>
        )}
        {hasLines && (
          <p className="mt-3">
            <Link className="underline" href={`/${lang}/print/${order.invoice ? "invoice" : "estimate"}/${token}`}>{order.invoice ? t.printInvoice : t.print}</Link>
          </p>
        )}
        {canCustomerApprove(status) && hasLines && (
          <form action={approve} className="mt-4">
            <p className="mb-2">{t.approveNote}</p>
            <button className="btn" data-testid="approve">{t.approve}</button>
          </form>
        )}
        {order.approvedAt && !canCustomerApprove(status) && status !== "CANCELLED" && <p className="mt-3 text-ok">{t.approved}</p>}
      </section>

      <p className="mt-8 text-sm text-muted">{t.keep} <span className="break-all font-mono">/{lang}/job/{token}</span></p>
      <p className="mt-1 text-sm text-muted">{t.emailNote}</p>
    </div>
  );
}
