import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/workshop";
import { alternates, formatPrice, pick } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[lang]/services">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const d = await getDictionary(lang);
  return { title: d.meta.servicesTitle, description: d.meta.servicesDesc, alternates: alternates(lang, "/services") };
}

export default async function Services({ params }: PageProps<"/[lang]/services">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const d = await getDictionary(lang);
  const [items, settings] = await Promise.all([db.serviceItem.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }), getSettings()]);
  return (
    <div className="mx-auto max-w-4xl px-4 py-12">
      <h1 className="text-4xl font-bold">{d.services.title}</h1>
      <p className="mt-2 text-muted">{d.services.rate.replace("{rate}", formatPrice(settings.labourRateCents, lang))}</p>
      <ul className="mt-6 grid gap-4">
        {items.map((s) => (
          <li key={s.id} className="card flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold">{pick(s, "name", lang)}</h2>
              <p className="text-muted">{pick(s, "desc", lang)}</p>
              <p className="mt-1 text-sm">{d.services.labour}: {Number(s.labourHours)} {d.services.hours}</p>
            </div>
            <Link href={`/${lang}/request?service=${s.id}`} className="btn btn-ghost">{d.services.request}</Link>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-sm text-muted">{d.services.note}</p>
    </div>
  );
}
