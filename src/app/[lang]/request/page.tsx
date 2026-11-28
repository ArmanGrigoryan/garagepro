import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { RequestForm } from "./RequestForm";
import { db } from "@/lib/db";
import { alternates, pick } from "@/lib/site";

export const dynamic = "force-dynamic";

const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

export async function generateMetadata({ params }: PageProps<"/[lang]/request">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const d = await getDictionary(lang);
  return { title: d.meta.requestTitle, description: d.meta.requestDesc, alternates: alternates(lang, "/request") };
}

export default async function RequestPage({ params, searchParams }: PageProps<"/[lang]/request">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const items = await db.serviceItem.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } });
  const preset = typeof sp.service === "string" && items.some((i) => i.id === sp.service) ? sp.service : undefined;
  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="mb-6 text-4xl font-bold">{d.request.title}</h1>
      <RequestForm lang={lang} d={d.request} services={items.map((i) => ({ id: i.id, name: pick(i, "name", lang) }))} preset={preset} minDate={day(1)} maxDate={day(90)} />
    </div>
  );
}
