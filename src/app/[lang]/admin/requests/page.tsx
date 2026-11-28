import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { convertAction, declineAction } from "../actions";
import { AutoRefresh } from "@/components/AutoRefresh";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { pick } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function Requests({ params }: PageProps<"/[lang]/admin/requests">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang);
  const d = await getDictionary(lang);
  const t = d.admin.requests;
  const rows = await db.request.findMany({ include: { customer: true, vehicle: true, service: true, order: true }, orderBy: { createdAt: "desc" }, take: 50 });
  return (
    <div>
      <AutoRefresh seconds={15} />
      <h1 className="text-3xl font-bold">{t.title}</h1>
      {rows.length === 0 ? <p className="mt-6 text-muted">{t.empty}</p> : (
        <ul className="mt-4 grid gap-3">
          {rows.map((r) => (
            <li key={r.id} className="card" data-testid="request-row">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>#{r.requestNo} · {r.customer.name}</strong>
                <span className="rounded bg-white px-2 py-0.5 text-sm">{d.status.request[r.status]}</span>
              </div>
              <p className="text-sm text-muted">{t.vehicle}: {r.vehicle.make} {r.vehicle.model} ({r.vehicle.year}) · {t.service}: {r.service ? pick(r.service, "name", lang) : "—"} · {t.preferred}: {r.preferredDate.toISOString().slice(0, 10)}</p>
              <p className="mt-1">{r.description}</p>
              {r.status === "NEW" && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <form action={convertAction.bind(null, lang, r.id)}><button className="btn">{t.convert}</button></form>
                  <form action={declineAction.bind(null, lang, r.id)}><button className="btn btn-ghost">{t.decline}</button></form>
                </div>
              )}
              {r.order && <p className="mt-2"><Link className="underline" href={`/${lang}/admin/orders/${r.order.id}`}>{t.orderLink} #{r.order.orderNo}</Link></p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
