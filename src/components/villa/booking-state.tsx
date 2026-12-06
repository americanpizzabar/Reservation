"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuote, type QuoteResponse } from "@/components/booking/use-quote";

export type VillaBookingState = {
  checkIn: string | null;
  checkOut: string | null;
  adults: number;
  children: number;
};

type Ctx = {
  slug: string;
  state: VillaBookingState;
  quote: { data: QuoteResponse | null; loading: boolean; failed: boolean };
  maxGuests: number;
  setRange: (checkIn: string | null, checkOut: string | null) => void;
  setGuests: (adults: number, children: number) => void;
};

const BookingContext = createContext<Ctx | null>(null);

export function VillaBookingProvider({
  slug,
  initial,
  maxGuests,
  children,
}: {
  slug: string;
  initial: VillaBookingState;
  maxGuests: number;
  children: ReactNode;
}) {
  const [state, setState] = useState<VillaBookingState>(initial);
  const quote = useQuote({
    slug,
    checkIn: state.checkIn,
    checkOut: state.checkOut,
    adults: state.adults,
    children: state.children,
    purpose: "stay",
    addons: [],
  });

  // 選択内容をURLに反映（共有・リロード時に復元できるように）
  useEffect(() => {
    const url = new URL(window.location.href);
    const set = (k: string, v: string | null) => (v ? url.searchParams.set(k, v) : url.searchParams.delete(k));
    set("checkIn", state.checkIn);
    set("checkOut", state.checkOut);
    set("adults", String(state.adults));
    set("children", state.children ? String(state.children) : null);
    window.history.replaceState(window.history.state, "", url.toString());
  }, [state]);

  const setRange = useCallback((checkIn: string | null, checkOut: string | null) => {
    setState((s) => ({ ...s, checkIn, checkOut }));
  }, []);
  const setGuests = useCallback(
    (adults: number, children: number) => {
      const a = Math.max(1, Math.min(maxGuests, adults));
      const c = Math.max(0, Math.min(maxGuests - a, children));
      setState((s) => ({ ...s, adults: a, children: c }));
    },
    [maxGuests],
  );
  const value = useMemo(
    () => ({ slug, state, quote, maxGuests, setRange, setGuests }),
    [slug, state, quote, maxGuests, setRange, setGuests],
  );
  return <BookingContext.Provider value={value}>{children}</BookingContext.Provider>;
}

export function useVillaBooking() {
  const ctx = useContext(BookingContext);
  if (!ctx) throw new Error("useVillaBooking must be used within VillaBookingProvider");
  return ctx;
}
