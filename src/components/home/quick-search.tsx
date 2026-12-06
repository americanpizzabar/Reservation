"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

type VillaOption = { slug: string; name: string; maxGuests: number };

function addDaysISO(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function QuickSearch({
  villas,
  today,
  initial,
  className,
}: {
  villas: VillaOption[];
  today: string;
  initial?: { checkIn?: string; checkOut?: string; guests?: number; villa?: string };
  className?: string;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [checkIn, setCheckIn] = useState(initial?.checkIn ?? "");
  const [checkOut, setCheckOut] = useState(initial?.checkOut ?? "");
  const [guests, setGuests] = useState(initial?.guests ?? 2);
  const [villa, setVilla] = useState(initial?.villa ?? "");
  const maxGuests = Math.max(2, ...villas.map((v) => v.maxGuests));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (checkIn) params.set("checkIn", checkIn);
    if (checkOut && (!checkIn || checkOut > checkIn)) params.set("checkOut", checkOut);
    params.set("adults", String(guests));
    if (villa) {
      router.push(`/villas/${villa}?${params.toString()}#booking`);
    } else {
      params.set("guests", String(guests));
      params.delete("adults");
      router.push(`/?${params.toString()}#villas`);
    }
  }

  const cell = "flex flex-col gap-1.5 px-5 py-3.5 text-left";
  const label = "font-caps text-[0.6rem] tracking-[0.32em] text-amber";
  const input =
    "w-full cursor-pointer border-0 bg-transparent p-0 text-[0.95rem] text-paper placeholder:text-fog focus:outline-none [color-scheme:dark]";

  return (
    <form
      id="search"
      onSubmit={submit}
      className={cn("glass grid grid-cols-2 border border-line-strong md:grid-cols-[1fr_1fr_0.8fr_1.2fr_auto]", className)}
      aria-label={t("home.searchTitle")}
    >
      <label className={cn(cell, "border-b border-r border-line md:border-b-0")}>
        <span className={label}>{t("common.checkIn")}</span>
        <input
          type="date"
          required
          min={today}
          value={checkIn}
          onChange={(e) => {
            setCheckIn(e.target.value);
            if (!checkOut || checkOut <= e.target.value) setCheckOut(addDaysISO(e.target.value, 1));
          }}
          className={input}
        />
      </label>
      <label className={cn(cell, "border-b border-line md:border-b-0 md:border-r")}>
        <span className={label}>{t("common.checkOut")}</span>
        <input
          type="date"
          required
          min={checkIn ? addDaysISO(checkIn, 1) : addDaysISO(today, 1)}
          value={checkOut}
          onChange={(e) => setCheckOut(e.target.value)}
          className={input}
        />
      </label>
      <label className={cn(cell, "border-r border-line")}>
        <span className={label}>{t("common.guests")}</span>
        <select value={guests} onChange={(e) => setGuests(Number(e.target.value))} className={cn(input, "appearance-none")}>
          {Array.from({ length: maxGuests }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n} className="bg-ink-850">
              {t("common.guestsCount", { count: n })}
            </option>
          ))}
        </select>
      </label>
      <label className={cn(cell, "md:border-r md:border-line")}>
        <span className={label}>{t("nav.villas")}</span>
        <select value={villa} onChange={(e) => setVilla(e.target.value)} className={cn(input, "appearance-none")}>
          <option value="" className="bg-ink-850">
            {t("common.allVillas")}
          </option>
          {villas.map((v) => (
            <option key={v.slug} value={v.slug} className="bg-ink-850">
              {v.name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="submit"
        className="col-span-2 flex cursor-pointer items-center justify-center gap-3 bg-amber px-8 py-4 font-caps text-[0.7rem] tracking-[0.3em] text-ink-950 transition-colors duration-500 hover:bg-amber-light md:col-span-1"
      >
        <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden>
          <circle cx="8.5" cy="8.5" r="6" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M13 13l5 5" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        {t("home.searchButton")}
      </button>
    </form>
  );
}
