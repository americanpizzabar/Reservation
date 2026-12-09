"use client";

/**
 * 決済画面まで進んだ予約手続き（日程を10分間仮押さえ中）をタブ単位で記録する。
 * 決済せずに入力へ戻ったり、ブラウザの「戻る」で離脱したりした場合に仮押さえを即時解放し、
 * 同じゲストが日程を選び直したときに「自分の仮押さえ」で満室扱いになるのを防ぐ。
 */
const KEY = "lumina_pending_checkout";

type PendingCheckout = { id: string; token: string };

export function rememberPendingCheckout(pending: PendingCheckout) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(pending));
  } catch {
    /* プライベートモード等で保存できない場合は何もしない */
  }
}

export function forgetPendingCheckout() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* noop */
  }
}

function readPendingCheckout(): PendingCheckout | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    const value = raw ? (JSON.parse(raw) as Partial<PendingCheckout>) : null;
    return value && typeof value.id === "string" && typeof value.token === "string" ? { id: value.id, token: value.token } : null;
  } catch {
    return null;
  }
}

let inflight: Promise<void> | null = null;

/** 未決済のまま離れた手続きがあれば取り消して仮押さえを解放する（決済済み・決済処理中のものはサーバー側で対象外） */
export function releasePendingCheckout(): Promise<void> {
  if (inflight) return inflight;
  const pending = typeof window === "undefined" ? null : readPendingCheckout();
  if (!pending) return Promise.resolve();
  forgetPendingCheckout();
  const request = fetch(`/api/bookings/${encodeURIComponent(pending.id)}/abandon`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: pending.token }),
    keepalive: true,
  }).then(
    () => undefined,
    () => undefined,
  );
  // 応答が遅くてもカレンダー表示を待たせすぎない（解放は裏で継続）
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, 4000));
  inflight = Promise.race([request, timeout]).finally(() => {
    inflight = null;
  });
  return inflight;
}
