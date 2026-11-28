import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../../dictionaries";
import { addLabourAction, addPartAction, assignAction, moveAction, removeLabourAction, removePartAction } from "../../actions";
import { db } from "@/lib/db";
import { canEditLines, labourLineCents, maskPlate, nextStatus, totals, type OrderStatus } from "@/lib/rules";
import { requireUser } from "@/lib/session";
import { getSettings } from "@/lib/workshop";
import { formatPrice } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function OrderPage({ params, searchParams }: PageProps<"/[lang]/admin/orders/[id]">) {
  const { lang, id } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang);
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const t = d.admin.order;
  const o = await db.workOrder.findUnique({ where: { id }, include: { customer: true, vehicle: true, mechanic: true, labour: true, parts: { include: { part: true } }, invoice: true } });
  if (!o) notFound();
  const [mechanics, allParts, settings] = await Promise.all([db.mechanic.findMany({ where: { active: true }, orderBy: { name: "asc" } }), db.part.findMany({ orderBy: { name: "asc" } }), getSettings()]);
  const status = o.status as OrderStatus;
  const editable = canEditLines(status);
  const tot = o.invoice ?? totals(o.labour, o.parts, settings.vatBp);
  const next = nextStatus(status);
  const canCancel = ["RECEIVED", "DIAGNOSING", "AWAITING_APPROVAL", "APPROVED"].includes(status);
  const errCode = typeof sp.err === "string" ? sp.err : null;
  const errMsg = errCode ? (t.error as Record<string, string>)[errCode]?.replace("{sku}", String(sp.sku ?? "")) ?? t.error.INVALID : null;
  return (
    <div>
      <p className="mb-2"><Link className="underline" href={`/${lang}/admin/board`}>← {t.back}</Link></p>
      <h1 className="text-3xl font-bold">{t.title} #{o.orderNo}</h1>
      <p className="mt-1 text-muted">{o.customer.name} · {o.vehicle.make} {o.vehicle.model} ({o.vehicle.year}) · <span className="font-mono">{maskPlate(o.vehicle.plate)}</span></p>
      <p className="mt-1" data-testid="order-status">{d.status.order[status]}</p>
      {errMsg && <p className="err mt-3" role="alert" data-testid="order-error">{errMsg}</p>}

      <div className="card mt-6 flex flex-wrap items-end gap-4">
        <form action={assignAction.bind(null, lang, o.id)} className="flex flex-wrap items-end gap-2">
          <div>
            <label className="label" htmlFor="mechanic">{t.mechanic}</label>
            <select id="mechanic" name="mechanic" className="field" defaultValue={o.mechanicId ?? ""} disabled={status === "COMPLETED" || status === "CANCELLED"}>
              <option value="">{t.unassigned}</option>
              {mechanics.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
          <button className="btn btn-ghost" disabled={status === "COMPLETED" || status === "CANCELLED"}>{t.assign}</button>
        </form>
        {next && (
          <form action={moveAction.bind(null, lang, o.id, next)}>
            <button className="btn" data-testid="advance">{t.advance}: {d.status.order[next]}</button>
          </form>
        )}
        {canCancel && (
          <form action={moveAction.bind(null, lang, o.id, "CANCELLED")}>
            <button className="btn btn-danger">{t.cancel}</button>
          </form>
        )}
      </div>

      <section className="mt-8">
        <h2 className="text-xl font-bold">{t.labour}</h2>
        <ul className="mt-2 grid gap-2">
          {o.labour.map((l) => (
            <li key={l.id} className="card flex flex-wrap items-center justify-between gap-2 py-2">
              <span>{l.description} · {l.hoursTenths / 10} {d.services.hours} × {formatPrice(l.rateCents, lang)}</span>
              <span className="flex items-center gap-3"><strong>{formatPrice(labourLineCents(l.hoursTenths, l.rateCents), lang)}</strong>
                {editable && <form action={removeLabourAction.bind(null, lang, o.id, l.id)}><button className="underline">{t.remove}</button></form>}
              </span>
            </li>
          ))}
        </ul>
        {editable && (
          <form action={addLabourAction.bind(null, lang, o.id)} className="mt-3 flex flex-wrap items-end gap-2">
            <div className="grow"><label className="label" htmlFor="description">{t.desc}</label><input id="description" name="description" className="field" required minLength={2} maxLength={120} /></div>
            <div><label className="label" htmlFor="hours">{t.hours}</label><input id="hours" name="hours" type="number" step="0.1" min="0.1" max="40" className="field w-28" required /></div>
            <button className="btn">{t.addLabour}</button>
          </form>
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-bold">{t.parts}</h2>
        <ul className="mt-2 grid gap-2">
          {o.parts.map((p) => (
            <li key={p.id} className="card flex flex-wrap items-center justify-between gap-2 py-2">
              <span>{p.part.name} <span className="font-mono text-sm text-muted">{p.part.sku}</span> × {p.quantity}</span>
              <span className="flex items-center gap-3"><strong>{formatPrice(p.quantity * p.unitPriceCents, lang)}</strong>
                {editable && <form action={removePartAction.bind(null, lang, o.id, p.id)}><button className="underline">{t.remove}</button></form>}
              </span>
            </li>
          ))}
        </ul>
        {editable && (
          <form action={addPartAction.bind(null, lang, o.id)} className="mt-3 flex flex-wrap items-end gap-2">
            <div className="grow">
              <label className="label" htmlFor="part">{t.part}</label>
              <select id="part" name="part" className="field" required>
                {allParts.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku}) · {formatPrice(p.priceCents, lang)} · {t.stock} {p.stock}</option>)}
              </select>
            </div>
            <div><label className="label" htmlFor="qty">{t.qty}</label><input id="qty" name="qty" type="number" min="1" max="50" step="1" defaultValue={1} className="field w-24" required /></div>
            <button className="btn">{t.addPart}</button>
          </form>
        )}
        {!editable && <p className="mt-2 text-sm text-muted">{t.locked}</p>}
      </section>

      <section className="card mt-8 max-w-sm">
        <p className="flex justify-between"><span>{t.subtotal}</span><span>{formatPrice(tot.subtotalCents, lang)}</span></p>
        <p className="flex justify-between"><span>{t.vat}</span><span>{formatPrice(tot.vatCents, lang)}</span></p>
        <p className="flex justify-between text-lg font-bold"><span>{t.total}</span><span data-testid="order-total">{formatPrice(tot.totalCents, lang)}</span></p>
      </section>

      <p className="mt-4 flex flex-wrap gap-4">
        <Link className="underline" href={`/${lang}/print/estimate/${o.token}`}>{t.printEstimate}</Link>
        {o.invoice && <Link className="underline" href={`/${lang}/print/invoice/${o.token}`}>{t.printInvoice}</Link>}
        <Link className="underline" href={`/${lang}/job/${o.token}`}>{d.status.title}</Link>
      </p>
    </div>
  );
}
