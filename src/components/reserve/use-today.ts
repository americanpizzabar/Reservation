"use client";

import { useSyncExternalStore } from "react";
import { todayInTokyo } from "@/lib/dates";

/** 開いたままのタブで日付が変わったときや、別のタブから戻ったときに見直す */
function subscribe(notify: () => void) {
  document.addEventListener("visibilitychange", notify);
  const timer = window.setInterval(notify, 60_000);
  return () => {
    document.removeEventListener("visibilitychange", notify);
    window.clearInterval(timer);
  };
}

const now = () => todayInTokyo();

/** 日本時間の今日。作り置きしたページの日付（rendered）が古くても、開いた時点の日付に直す */
export function useToday(rendered: string): string {
  return useSyncExternalStore(subscribe, now, () => rendered);
}
