import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { AutoRefresh } from "@/components/AutoRefresh";
import { db } from "@/lib/db";
import { isClosed, isOverdue, partsAlert, totals, type OrderStatus } from "@/lib/rules";
import { requireUser } from "@/lib/session";
import { getSettings } from "@/lib/workshop";
import { formatPrice } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function Dashboard({ params, searchParams }: PageProps<"/[lang]/admin">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang);
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const t = d.admin.dashboard;
  const today = new Date().toISOString().slice(0, 10);
  const [orders, parts, newRequests, settings, invoices] = await Promise.all([
    db.workOrder.findMany({ include: { labour: true, parts: true } }),
    db.part.findMany({ orderBy: { name: "asc" } }),
    db.request.count({ where: { status: "NEW" } }),
    getSettings(),
    db.invoice.aggregate({ _sum: { totalCents: true } }),
  ]);
  const open = orders.filter((o) => !isClosed(o.status as OrderStatus));
  const overdue = open.filter((o) => isOverdue(o.dueDate.toISOString().slice(0, 10), o.status as OrderStatus, today));
  const revenue = open.reduce((s, o) => s + totals(o.labour, o.parts, settings.vatBp).totalCents, 0);
  const alerts = parts.filter((p) => partsAlert(p.stock, p.lowStockAt));
  const stats: [string, string, string][] = [
    [t.open, String(open.length), "stat-open"],
    [t.overdue, String(overdue.length), "stat-overdue"],
    [t.newRequests, String(newRequests), "stat-requests"],
    [t.revenue, formatPrice(revenue, lang), "stat-revenue"],
    [t.invoiced, formatPrice(invoices._sum.totalCents ?? 0, lang), "stat-invoiced"],
  ];
  return (
    <div>
      <AutoRefresh seconds={15} />
      <h1 className="text-3xl font-bold">{t.title}</h1>
      {sp.forbidden && <p className="err mt-3" role="alert">{d.admin.forbidden}</p>}
      <dl className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map(([label, value, id]) => (
          <div key={id} className="card">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-1 text-3xl font-bold" data-testid={id}>{value}</dd>
          </div>
        ))}
      </dl>
      <h2 className="mt-8 text-xl font-bold">{t.alerts}</h2>
      {alerts.length === 0 ? (
        <p className="mt-2 text-muted">{t.none}</p>
      ) : (
        <ul className="mt-2 grid gap-2">
          {alerts.map((p) => (
            <li key={p.id} className="card flex justify-between py-2" data-testid="parts-alert">
              <span>{p.name} <span className="font-mono text-sm text-muted">{p.sku}</span></span>
              <strong>{p.stock} {t.left}</strong>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-6"><Link className="underline" href={`/${lang}/admin/board`}>{d.admin.nav.board}</Link></p>
    </div>
  );
}
