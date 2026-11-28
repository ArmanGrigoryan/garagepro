import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { savePartAction } from "../actions";
import { db } from "@/lib/db";
import { partsAlert } from "@/lib/rules";
import { requireUser } from "@/lib/session";
import { formatPrice } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function PartsAdmin({ params, searchParams }: PageProps<"/[lang]/admin/parts">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const user = await requireUser(lang);
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const t = d.admin.parts;
  const parts = await db.part.findMany({ orderBy: { name: "asc" } });
  const owner = user.role === "OWNER";
  return (
    <div>
      <h1 className="text-3xl font-bold">{t.title}</h1>
      {sp.err && <p className="err mt-3" role="alert">{d.admin.order.error.INVALID}</p>}
      <ul className="mt-4 grid gap-3">
        {parts.map((p) => (
          <li key={p.id} className="card" data-testid="part-row">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>{p.name} <span className="font-mono text-sm text-muted">{p.sku}</span></strong>
              {partsAlert(p.stock, p.lowStockAt) && <span className="rounded bg-danger px-2 py-0.5 text-xs font-bold text-white">{t.low}</span>}
            </div>
            {owner ? (
              <form action={savePartAction.bind(null, lang, p.id)} className="mt-2 flex flex-wrap items-end gap-2">
                <div><label className="label" htmlFor={`price-${p.id}`}>{t.price}</label><input id={`price-${p.id}`} name="price" type="number" step="0.01" min="0" defaultValue={(p.priceCents / 100).toFixed(2)} className="field w-32" /></div>
                <div><label className="label" htmlFor={`stock-${p.id}`}>{t.stock}</label><input id={`stock-${p.id}`} name="stock" type="number" step="1" min="0" defaultValue={p.stock} className="field w-24" /></div>
                <div><label className="label" htmlFor={`low-${p.id}`}>{t.lowAt}</label><input id={`low-${p.id}`} name="lowAt" type="number" step="1" min="0" defaultValue={p.lowStockAt} className="field w-24" /></div>
                <button className="btn">{t.save}</button>
              </form>
            ) : (
              <p className="mt-1 text-sm text-muted">{formatPrice(p.priceCents, lang)} · {t.stock}: {p.stock}</p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
