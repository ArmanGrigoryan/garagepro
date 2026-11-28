import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "./dictionaries";
import { alternates } from "@/lib/site";

export async function generateMetadata({ params }: PageProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const d = await getDictionary(lang);
  return { title: d.meta.homeTitle, description: d.meta.homeDesc, alternates: alternates(lang) };
}

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const d = await getDictionary(lang);
  const h = d.home;
  const steps = [[h.step1, h.step1d], [h.step2, h.step2d], [h.step3, h.step3d]];
  const ld = { "@context": "https://schema.org", "@type": "AutoRepair", name: "GaragePro Demo Garage", description: d.meta.homeDesc };
  return (
    <div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      <section className="bg-charcoal text-[#eef3f6]">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <p className="text-sm uppercase tracking-widest opacity-80">{h.eyebrow}</p>
          <h1 className="mt-2 max-w-2xl text-5xl font-bold">{h.title}</h1>
          <p className="mt-4 max-w-xl text-lg opacity-90">{h.lead}</p>
          <Link href={`/${lang}/request`} className="btn mt-8" style={{ background: "#8fe3d8", color: "#0e3b38", borderColor: "#8fe3d8" }}>{h.cta}</Link>
        </div>
      </section>
      <section className="mx-auto grid max-w-6xl gap-4 px-4 py-12 md:grid-cols-3">
        {steps.map(([t, p], i) => (
          <div key={t} className="card">
            <p className="font-display text-3xl text-brass">{i + 1}</p>
            <h2 className="mt-1 text-xl font-bold">{t}</h2>
            <p className="mt-2 text-muted">{p}</p>
          </div>
        ))}
      </section>
      <section className="mx-auto grid max-w-6xl gap-4 px-4 md:grid-cols-2">
        <div className="card"><h2 className="text-xl font-bold">{h.hoursTitle}</h2><p className="mt-2">{h.hours}</p></div>
        <div className="card"><h2 className="text-xl font-bold">{h.locationTitle}</h2><p className="mt-2">{h.location}</p></div>
      </section>
    </div>
  );
}
