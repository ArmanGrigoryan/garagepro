"use server";

import { redirect } from "next/navigation";
import { ShopError, requestRepair } from "@/lib/workshop";

export type RequestState = { error?: string } | null;

export async function submitRequest(lang: string, _prev: RequestState, fd: FormData): Promise<RequestState> {
  const s = (k: string) => String(fd.get(k) ?? "").trim();
  let token: string;
  try {
    const r = await requestRepair({
      customerName: s("name"), customerEmail: s("email"), customerPhone: s("phone") || undefined,
      make: s("make"), model: s("model"), year: Number(s("year")), plate: s("plate"),
      serviceId: s("service") || undefined, description: s("description"), preferredDate: s("date"),
      locale: ["en", "nl", "fr"].includes(lang) ? lang : "en",
    });
    token = r.token;
  } catch (e) {
    if (e instanceof ShopError) return { error: e.code };
    throw e;
  }
  redirect(`/${lang}/job/${token}?new=1`);
}
