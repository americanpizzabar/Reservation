"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** 決済確認中の画面を一定間隔で再取得（最大 attempts 回） */
export function AutoRefresh({ intervalMs = 4000, attempts = 8 }: { intervalMs?: number; attempts?: number }) {
  const router = useRouter();
  useEffect(() => {
    let count = 0;
    const timer = setInterval(() => {
      count += 1;
      if (count > attempts) {
        clearInterval(timer);
        return;
      }
      router.refresh();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [router, intervalMs, attempts]);
  return null;
}
