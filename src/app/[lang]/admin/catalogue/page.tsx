import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { saveServiceAction, saveSettingsAction } from "../actions";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { getSettings } from "@/lib/workshop";
import { pick } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function Catalogue({ params, searchParams }: PageProps<"/[lang]/admin/catalogue">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang, ["OWNER"]);
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const t = d.admin.catalogue;
  const [services, mechanics, settings] = await Promise.all([db.serviceItem.findMany({ orderBy: { sortOrder: "asc" } }), db.mechanic.findMany({ orderBy: { name: "asc" } }), getSettings()]);
  return (
    <div>
      <h1 className="text-3xl font-bold">{t.title}</h1>
      {sp.err && <p className="err mt-3" role="alert">{d.admin.order.error.INVALID}</p>}

      <h2 className="mt-6 text-xl font-bold">{t.settings}</h2>
      <form action={saveSettingsAction.bind(null, lang)} className="card mt-2 flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="rate">{t.rate}</label><input id="rate" name="rate" type="number" step="0.01" min="1" defaultValue={(settings.labourRateCents / 100).toFixed(2)} className="field w-36" /></div>
        <div><label className="label" htmlFor="vat">{t.vat}</label><input id="vat" name="vat" type="number" step="0.01" min="0" max="50" defaultValue={(settings.vatBp / 100).toFixed(2)} className="field w-28" /></div>
        <div><label className="label" htmlFor="dueDays">{t.dueDays}</label><input id="dueDays" name="dueDays" type="number" step="1" min="0" max="60" defaultValue={settings.defaultDueDays} className="field w-28" /></div>
        <button className="btn">{t.save}</button>
      </form>

      <h2 className="mt-8 text-xl font-bold">{t.services}</h2>
      <ul className="mt-2 grid gap-3">
        {services.map((s) => (
          <li key={s.id} className="card">
            <strong>{pick(s, "name", lang)}</strong>
            <form action={saveServiceAction.bind(null, lang, s.id)} className="mt-2 flex flex-wrap items-end gap-3">
              <div><label className="label" htmlFor={`h-${s.id}`}>{t.hours}</label><input id={`h-${s.id}`} name="hours" type="number" step="0.1" min="0.1" max="40" defaultValue={Number(s.labourHours)} className="field w-28" /></div>
              <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="active" defaultChecked={s.active} /> {t.active}</label>
              <button className="btn">{t.save}</button>
            </form>
          </li>
        ))}
      </ul>

      <h2 className="mt-8 text-xl font-bold">{t.mechanics}</h2>
      <ul className="mt-2 grid gap-2">
        {mechanics.map((m) => <li key={m.id} className="card py-2">{m.name}</li>)}
      </ul>
    </div>
  );
}
