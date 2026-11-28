import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { AutoRefresh } from "@/components/AutoRefresh";
import { db } from "@/lib/db";
import { FLOW, isOverdue, type OrderStatus } from "@/lib/rules";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Board({ params }: PageProps<"/[lang]/admin/board">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang);
  const d = await getDictionary(lang);
  const t = d.admin.board;
  const today = new Date().toISOString().slice(0, 10);
  const orders = await db.workOrder.findMany({
    where: { status: { not: "CANCELLED" } },
    include: { vehicle: true, customer: true, mechanic: true, parts: true },
    orderBy: { dueDate: "asc" },
  });
  return (
    <div>
      <AutoRefresh seconds={10} />
      <h1 className="text-3xl font-bold">{t.title}</h1>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {FLOW.map((s) => {
          const col = orders.filter((o) => o.status === s);
          return (
            <section key={s} className="card" aria-label={d.status.order[s]} data-testid={`col-${s}`}>
              <h2 className="text-lg font-bold">{d.status.order[s]} <span className="text-muted">({col.length})</span></h2>
              {col.length === 0 ? <p className="mt-2 text-sm text-muted">{t.empty}</p> : (
                <ul className="mt-2 grid gap-2">
                  {col.map((o) => {
                    const late = isOverdue(o.dueDate.toISOString().slice(0, 10), o.status as OrderStatus, today);
                    return (
                      <li key={o.id} className="rounded border border-line bg-white p-3 text-sm" data-testid="board-card">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <strong>#{o.orderNo} · {o.vehicle.make} {o.vehicle.model}</strong>
                          {late && <span className="rounded bg-danger px-2 py-0.5 text-xs font-bold text-white">{t.overdue}</span>}
                        </div>
                        <p className="text-muted">{o.customer.name} · {t.mechanic}: {o.mechanic?.name ?? t.none} · {t.due}: {o.dueDate.toISOString().slice(0, 10)}</p>
                        <p>{o.summary}{o.parts.length > 0 ? ` · ${t.partsRequired}: ${o.parts.reduce((n, p) => n + p.quantity, 0)}` : ""}</p>
                        <Link className="mt-1 inline-block underline" href={`/${lang}/admin/orders/${o.id}`}>{t.details}</Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
