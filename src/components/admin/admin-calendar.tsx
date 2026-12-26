"use client";

import { useMemo, useState } from "react";
import { updateCalendarAction } from "@/app/admin/_actions/calendar";
import type { AdminCalendarDay } from "@/lib/admin/queries";
import { cn } from "@/lib/utils";
import { ActionForm, SubmitButton } from "./forms";
import { btnOutline, btnPrimary, inputCls, labelCls } from "./ui";

const WEEK = ["日", "月", "火", "水", "木", "金", "土"];
const SOURCE_LABEL = { synced: "同期", override: "上書", fallback: "既定" } as const;

function dow(date: string) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function AdminCalendar({ propertyId, days, today, beds24 }: { propertyId: string; days: AdminCalendarDay[]; today: string; beds24: boolean }) {
  const [anchor, setAnchor] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  const from = anchor && end ? (anchor < end ? anchor : end) : anchor;
  const to = anchor && end ? (anchor < end ? end : anchor) : anchor;
  const lead = days.length ? dow(days[0].date) : 0;
  const selectedDays = useMemo(() => days.filter((d) => from && to && d.date >= from && d.date <= to), [days, from, to]);

  function onPick(date: string, shift: boolean) {
    if (!anchor || (end && !shift)) {
      setAnchor(date);
      setEnd(null);
      return;
    }
    setEnd(date);
  }

  const hidden = (
    <>
      <input type="hidden" name="propertyId" value={propertyId} />
      <input type="hidden" name="from" value={from ?? ""} />
      <input type="hidden" name="to" value={to ?? ""} />
    </>
  );
  const avg = selectedDays.length ? Math.round(selectedDays.reduce((s, d) => s + d.price, 0) / selectedDays.length) : 0;

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
      <div>
        <div className="grid grid-cols-7 border-l border-t border-line text-xs">
          {WEEK.map((w, i) => (
            <div
              key={w}
              className={cn("border-b border-r border-line bg-ink-900 py-2 text-center text-[0.68rem]", i === 0 ? "text-danger/80" : i === 6 ? "text-sky-300/80" : "text-fog")}
            >
              {w}
            </div>
          ))}
          {Array.from({ length: lead }, (_, i) => (
            <div key={`lead-${i}`} className="border-b border-r border-line bg-ink-950" />
          ))}
          {days.map((d) => {
            const selected = from && to && d.date >= from && d.date <= to;
            const past = d.date < today;
            return (
              <button
                key={d.date}
                type="button"
                onClick={(e) => onPick(d.date, e.shiftKey)}
                className={cn(
                  "relative flex min-h-[92px] cursor-pointer flex-col items-stretch border-b border-r border-line p-1.5 text-left transition-colors",
                  past ? "bg-ink-950 opacity-45" : "bg-ink-900 hover:bg-ink-800",
                  (d.ownerBlocked || d.blackout) && !d.booking && "bg-[repeating-linear-gradient(135deg,transparent,transparent_6px,rgba(255,255,255,0.04)_6px,rgba(255,255,255,0.04)_12px)]",
                  selected && "outline outline-1 -outline-offset-1 outline-amber bg-amber/10",
                )}
                aria-pressed={Boolean(selected)}
                aria-label={d.date}
              >
                <span className="flex items-center justify-between">
                  <span className={cn("tabular-nums", d.date === today ? "text-amber" : "text-mist")}>{Number(d.date.slice(8))}</span>
                  <span
                    className={cn(
                      "text-[0.58rem]",
                      d.source === "override" ? "text-amber" : d.source === "fallback" ? "text-danger/80" : "text-fog",
                    )}
                  >
                    {SOURCE_LABEL[d.source]}
                  </span>
                </span>
                <span className="price mt-1 text-[0.8rem] text-paper">¥{d.price.toLocaleString("ja-JP")}</span>
                {d.minNightsSource === "manual" ? (
                  <span className="text-[0.6rem] text-amber" title="管理画面で設定（同期した値より優先）">最低{d.minNights}泊・手動</span>
                ) : d.minNights > 1 ? (
                  <span className="text-[0.6rem] text-fog" title={d.minNightsSource === "synced" ? (beds24 ? "Beds24から同期" : "Airbnb等から同期") : "物件の既定値"}>
                    最低{d.minNights}泊{d.minNightsSource === "synced" ? "・同期" : ""}
                  </span>
                ) : null}
                {d.limits.length ? <span className="text-[0.6rem] text-fog">{d.limits.join("・")}</span> : null}
                <span className="mt-auto">
                  {d.booking ? (
                    <span className="block truncate bg-amber/90 px-1 text-[0.62rem] text-ink-950">
                      {d.booking.code} {d.booking.guestName}
                    </span>
                  ) : d.blackout ? (
                    <span className="block truncate border border-line-strong px-1 text-[0.62rem] text-mist">休止（Beds24）</span>
                  ) : d.icalBlocked ? (
                    <span className="block truncate bg-mist/30 px-1 text-[0.62rem] text-paper">
                      {beds24 ? (d.syncedPrice == null ? "受付停止（料金なし）" : "他サイトの予約など") : "他チャネル予約"}
                    </span>
                  ) : d.ownerBlocked ? (
                    <span className="block truncate border border-line-strong px-1 text-[0.62rem] text-mist">オーナーブロック</span>
                  ) : d.status === "held" ? (
                    <span className="block truncate border border-amber/50 px-1 text-[0.62rem] text-amber">決済手続き中</span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[0.7rem] text-fog">
          <span>
            <span className="text-mist">同期</span>＝{beds24 ? "Beds24の料金" : "Airbnb等の価格"}×掛け率
          </span>
          <span>
            <span className="text-amber">上書</span>＝手動設定（最優先）
          </span>
          <span>
            <span className="text-danger/80">既定</span>＝物件に登録したデフォルト単価（取り込んだ料金がない日）
          </span>
          <span>クリックで開始日、もう一度クリック（またはShift+クリック）で終了日を選択</span>
        </div>
      </div>

      <aside className="space-y-4 xl:sticky xl:top-6 xl:self-start">
        <div className="border border-line bg-ink-900 p-4">
          <p className={labelCls}>選択中の期間</p>
          {from ? (
            <>
              <p className="text-sm text-paper tabular-nums">
                {from}
                {to && to !== from ? ` 〜 ${to}` : ""}
                <span className="ml-2 text-xs text-fog">{selectedDays.length}日</span>
              </p>
              <p className="mt-1 text-xs text-mist">平均販売単価 ¥{avg.toLocaleString("ja-JP")}</p>
              <button type="button" onClick={() => (setAnchor(null), setEnd(null))} className="mt-2 cursor-pointer text-xs text-fog hover:text-amber">
                選択を解除
              </button>
            </>
          ) : (
            <p className="text-sm text-fog">カレンダーの日付を選択してください</p>
          )}
        </div>

        <fieldset disabled={!from} className="space-y-4 disabled:opacity-40">
          <div className="border border-line bg-ink-900 p-4">
            <p className={labelCls}>料金の上書き（1泊・税込）</p>
            <ActionForm action={updateCalendarAction} className="space-y-2">
              {hidden}
              <input type="hidden" name="op" value="override" />
              <input name="price" type="number" min={1000} step={100} required placeholder="例: 68000" className={`${inputCls} tabular-nums`} />
              <SubmitButton className={`${btnPrimary} w-full`}>上書きを設定</SubmitButton>
            </ActionForm>
            <ActionForm action={updateCalendarAction} className="mt-2">
              {hidden}
              <input type="hidden" name="op" value="clearOverride" />
              <SubmitButton className={`${btnOutline} w-full`}>上書きを解除（元の料金に戻す）</SubmitButton>
            </ActionForm>
          </div>

          <div className="border border-line bg-ink-900 p-4">
            <p className={labelCls}>{beds24 ? "休止日（Beds24 に設定し、Airbnb などにも反映）" : "オーナーブロック（自社サイト・iCal エクスポートで販売停止）"}</p>
            <div className="grid grid-cols-2 gap-2">
              <ActionForm action={updateCalendarAction}>
                {hidden}
                <input type="hidden" name="op" value="block" />
                <SubmitButton className={`${btnOutline} w-full`}>{beds24 ? "休止にする" : "ブロック"}</SubmitButton>
              </ActionForm>
              <ActionForm action={updateCalendarAction}>
                {hidden}
                <input type="hidden" name="op" value="unblock" />
                <SubmitButton className={`${btnOutline} w-full`}>解除</SubmitButton>
              </ActionForm>
            </div>
          </div>

          <div className="border border-line bg-ink-900 p-4">
            <p className={labelCls}>最低宿泊数（チェックイン日に適用）</p>
            <ActionForm action={updateCalendarAction} className="grid grid-cols-[1fr_auto] gap-2">
              {hidden}
              <input type="hidden" name="op" value="minNights" />
              <input name="minNights" type="number" min={1} max={30} required placeholder="2" className={`${inputCls} tabular-nums`} />
              <SubmitButton className={btnOutline}>設定</SubmitButton>
            </ActionForm>
            <ActionForm action={updateCalendarAction} className="mt-2">
              {hidden}
              <input type="hidden" name="op" value="clearMinNights" />
              <SubmitButton className={`${btnOutline} w-full`}>解除（同期値・物件既定に戻す）</SubmitButton>
            </ActionForm>
            <p className="mt-2 text-[0.7rem] leading-5 text-fog">
              手動設定は同期で上書きされず、同期した値より優先されます。1 を設定すると、{beds24 ? "Beds24" : "Airbnb"} 側が2泊以上でも自社サイトでは1泊から予約できます。
            </p>
          </div>
        </fieldset>
      </aside>
    </div>
  );
}
