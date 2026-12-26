"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { DISPLAY_CURRENCIES, formatApprox, formatJPY, type DisplayCurrency } from "@/lib/money";
import { cn } from "@/lib/utils";

const COOKIE = "lumina_currency";

type CurrencyContextValue = { currency: DisplayCurrency; setCurrency: (c: DisplayCurrency) => void };
const CurrencyContext = createContext<CurrencyContextValue>({ currency: "JPY", setCurrency: () => undefined });

function readCookie(): DisplayCurrency | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${COOKIE}=([A-Z]{3})`));
  const value = match?.[1] as DisplayCurrency | undefined;
  return value && DISPLAY_CURRENCIES.includes(value) ? value : null;
}

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [currency, setState] = useState<DisplayCurrency>("JPY");
  useEffect(() => {
    const saved = readCookie();
    if (saved) setState(saved);
  }, []);
  const setCurrency = useCallback((c: DisplayCurrency) => {
    setState(c);
    document.cookie = `${COOKIE}=${c}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  }, []);
  const value = useMemo(() => ({ currency, setCurrency }), [currency, setCurrency]);
  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency() {
  return useContext(CurrencyContext);
}

/** 円表示＋（選択通貨が円以外なら）参考換算額 */
export function Price({
  amount,
  locale,
  className,
  approxClassName,
  inline = false,
}: {
  amount: number;
  locale: string;
  className?: string;
  approxClassName?: string;
  inline?: boolean;
}) {
  const { currency } = useCurrency();
  return (
    <span className={cn("price", className)}>
      {formatJPY(amount, locale)}
      {currency !== "JPY" ? (
        <span className={cn("font-sans font-normal text-faint", inline ? "ml-2 text-sm" : "mt-1.5 block text-sm", approxClassName)}>
          ≈ {formatApprox(amount, currency, locale)}
        </span>
      ) : null}
    </span>
  );
}

export function CurrencySelect({ label, className }: { label: string; className?: string }) {
  const { currency, setCurrency } = useCurrency();
  return (
    <label className={cn("relative inline-flex h-11 items-center text-soft transition-colors hover:text-fg", className)}>
      <span className="sr-only">{label}</span>
      <select
        value={currency}
        onChange={(e) => setCurrency(e.target.value as DisplayCurrency)}
        className="h-full cursor-pointer appearance-none bg-transparent pr-5 text-sm focus-visible:outline-2 focus-visible:outline-accent"
      >
        {DISPLAY_CURRENCIES.map((c) => (
          <option key={c} value={c} className="bg-ink-850 text-paper">
            {c}
          </option>
        ))}
      </select>
      <svg aria-hidden viewBox="0 0 12 8" className="pointer-events-none absolute right-0 h-2 w-2.5">
        <path d="M1 1l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    </label>
  );
}
