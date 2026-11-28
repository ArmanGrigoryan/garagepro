"use client";

import { useActionState } from "react";
import { submitRequest, type RequestState } from "./actions";

type Dict = {
  vehicle: string; make: string; model: string; year: string; plate: string; plateHint: string; service: string; other: string; description: string; date: string;
  you: string; name: string; email: string; phone: string; submit: string; submitting: string; privacy: string; errors: Record<string, string>;
};

const ERR: Record<string, string> = { INVALID: "description", BAD_PLATE: "plate", BAD_YEAR: "year", BAD_DATE: "date", NOT_FOUND: "generic" };

export function RequestForm({ lang, d, services, preset, minDate, maxDate }: { lang: string; d: Dict; services: { id: string; name: string }[]; preset?: string; minDate: string; maxDate: string }) {
  const [state, action, pending] = useActionState<RequestState, FormData>(submitRequest.bind(null, lang), null);
  const msg = state?.error ? d.errors[ERR[state.error] ?? "generic"] : null;
  return (
    <form action={action} className="grid gap-6">
      <fieldset className="card grid gap-4 md:grid-cols-2">
        <legend className="px-1 font-bold">{d.vehicle}</legend>
        <div><label className="label" htmlFor="make">{d.make}</label><input id="make" name="make" className="field" required maxLength={40} /></div>
        <div><label className="label" htmlFor="model">{d.model}</label><input id="model" name="model" className="field" required maxLength={40} /></div>
        <div><label className="label" htmlFor="year">{d.year}</label><input id="year" name="year" type="number" inputMode="numeric" min={1980} className="field" required /></div>
        <div>
          <label className="label" htmlFor="plate">{d.plate}</label>
          <input id="plate" name="plate" className="field" required maxLength={10} aria-describedby="plate-hint" />
          <p id="plate-hint" className="mt-1 text-xs text-muted">{d.plateHint}</p>
        </div>
        <div className="md:col-span-2">
          <label className="label" htmlFor="service">{d.service}</label>
          <select id="service" name="service" className="field" defaultValue={preset ?? ""}>
            <option value="">{d.other}</option>
            {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div className="md:col-span-2"><label className="label" htmlFor="description">{d.description}</label><textarea id="description" name="description" rows={4} className="field" required minLength={5} maxLength={500} /></div>
        <div><label className="label" htmlFor="date">{d.date}</label><input id="date" name="date" type="date" min={minDate} max={maxDate} className="field" required /></div>
      </fieldset>
      <fieldset className="card grid gap-4 md:grid-cols-2">
        <legend className="px-1 font-bold">{d.you}</legend>
        <div><label className="label" htmlFor="name">{d.name}</label><input id="name" name="name" autoComplete="name" className="field" required minLength={2} maxLength={80} /></div>
        <div><label className="label" htmlFor="email">{d.email}</label><input id="email" name="email" type="email" autoComplete="email" className="field" required maxLength={120} /></div>
        <div><label className="label" htmlFor="phone">{d.phone}</label><input id="phone" name="phone" type="tel" autoComplete="tel" className="field" maxLength={30} /></div>
      </fieldset>
      {msg && <p className="err" role="alert">{msg}</p>}
      <p className="text-sm text-muted">{d.privacy}</p>
      <button className="btn w-fit" disabled={pending}>{pending ? d.submitting : d.submit}</button>
    </form>
  );
}
