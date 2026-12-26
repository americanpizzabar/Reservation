"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** 確認中の画面を自動で更新する（最初の30秒は4秒ごと、その後は20秒ごと。minutes を過ぎたら止める） */
export function AutoRefresh({ minutes = 0.5 }: { minutes?: number }) {
  const router = useRouter();
  useEffect(() => {
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      const elapsed = Date.now() - started;
      if (elapsed >= minutes * 60_000) return;
      timer = setTimeout(
        () => {
          router.refresh();
          schedule();
        },
        elapsed < 30_000 ? 4_000 : 20_000,
      );
    };
    schedule();
    return () => clearTimeout(timer);
  }, [router, minutes]);
  return null;
}
