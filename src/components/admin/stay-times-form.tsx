"use client";

import { useState } from "react";
import { saveStayTimesAction } from "@/app/admin/_actions/properties";
import type { BookingPurpose } from "@/db/schema";
import { formatJPY } from "@/lib/money";
import {
  isTime,
  MAX_WIDTH,
  movedTime,
  STAY_TIME_KINDS,
  stayTimeChoices,
  stayTimesProblem,
  turnover,
  WIDTH_STEP,
  widthLabel,
  type StayTimeKind,
  type StayTimes,
} from "@/lib/stay-times";
import { ActionForm, SubmitButton } from "./forms";
import { inputCls, labelCls, selectCls } from "./ui";

type Offer = {
  kind: StayTimeKind;
  enabled: boolean;
  maxMinutes: number;
  price: number;
  pricingType: "per_stay" | "per_hour";
  purposes: BookingPurpose[];
};

const TEXT: Record<StayTimeKind, { title: string; width: string; edge: (t: string) => string; rule: string }> = {
  early_check_in: {
    title: "アーリーチェックイン",
    width: "通常より何時間早くまで",
    edge: (t) => `${t}から`,
    rule: "前日の夜に宿泊や休止が入っている日程では、自動で受け付けません。",
  },
  late_check_out: {
    title: "レイトチェックアウト",
    width: "通常より何時間遅くまで",
    edge: (t) => `${t}まで`,
    rule: "チェックアウト当日の夜に宿泊や休止が入っている日程では、自動で受け付けません。",
  },
};
const PURPOSES: [BookingPurpose, string][] = [
  ["stay", "宿泊"],
  ["studio", "撮影利用"],
  ["showroom", "ショールーム体験"],
];
const WIDTHS = Array.from({ length: MAX_WIDTH / WIDTH_STEP }, (_, i) => (i + 1) * WIDTH_STEP);

export function StayTimesForm({ propertyId, times: savedTimes, offers }: { propertyId: string; times: StayTimes; offers: Offer[] }) {
  const [times, setTimes] = useState(savedTimes);
  const [state, setState] = useState(
    () =>
      Object.fromEntries(
        STAY_TIME_KINDS.map((kind) => {
          const o = offers.find((x) => x.kind === kind);
          return [
            kind,
            {
              enabled: o?.enabled ?? false,
              maxMinutes: o?.maxMinutes ?? 120,
              price: o ? String(o.price) : "",
              pricingType: o?.pricingType ?? "per_stay",
              purposes: o?.purposes ?? ["stay", "studio"],
            },
          ];
        }),
      ) as Record<StayTimeKind, Omit<Offer, "kind" | "price"> & { price: string }>,
  );
  const width = (kind: StayTimeKind) => (state[kind].enabled ? state[kind].maxMinutes : 0);
  const problem = stayTimesProblem(times, width("early_check_in"), width("late_check_out"));
  const valid = isTime(times.checkIn) && isTime(times.checkOut);
  const gap = valid ? turnover(times, width("early_check_in"), width("late_check_out")) : null;

  return (
    <ActionForm action={saveStayTimesAction} className="space-y-6">
      <input type="hidden" name="id" value={propertyId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          <span className={labelCls}>通常のチェックイン（この時刻から）</span>
          <input
            type="time"
            name="checkInTime"
            required
            value={times.checkIn}
            onChange={(e) => setTimes((t) => ({ ...t, checkIn: e.target.value }))}
            className={inputCls}
          />
        </label>
        <label>
          <span className={labelCls}>通常のチェックアウト（この時刻まで）</span>
          <input
            type="time"
            name="checkOutTime"
            required
            value={times.checkOut}
            onChange={(e) => setTimes((t) => ({ ...t, checkOut: e.target.value }))}
            className={inputCls}
          />
        </label>
      </div>

      {STAY_TIME_KINDS.map((kind) => {
        const s = state[kind];
        const text = TEXT[kind];
        const set = (patch: Partial<typeof s>) => setState((all) => ({ ...all, [kind]: { ...all[kind], ...patch } }));
        const choices = valid ? stayTimeChoices({ kind, maxMinutes: s.maxMinutes, price: Number(s.price) || 0, pricingType: s.pricingType }, times) : [];
        return (
          <fieldset key={kind} className="border border-line p-4">
            <legend className="px-2">
              <label className="flex cursor-pointer items-center gap-2 text-sm text-paper">
                <input
                  type="checkbox"
                  name={`${kind}.enabled`}
                  checked={s.enabled}
                  onChange={(e) => set({ enabled: e.target.checked })}
                  className="accent-amber"
                />
                {text.title}を提供する
              </label>
            </legend>
            {s.enabled ? (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-3">
                  <label>
                    <span className={labelCls}>{text.width}</span>
                    <select
                      name={`${kind}.maxMinutes`}
                      value={s.maxMinutes}
                      onChange={(e) => set({ maxMinutes: Number(e.target.value) })}
                      className={selectCls}
                    >
                      {WIDTHS.map((m) => {
                        const time = valid ? movedTime(kind, times, m) : null;
                        return time || m === s.maxMinutes ? (
                          <option key={m} value={m}>
                            {widthLabel(m)}
                            {time ? `（${text.edge(time)}）` : ""}
                          </option>
                        ) : null;
                      })}
                    </select>
                  </label>
                  <label>
                    <span className={labelCls}>料金（円・税込）</span>
                    <input
                      type="number"
                      name={`${kind}.price`}
                      min={0}
                      max={1_000_000}
                      required
                      value={s.price}
                      onChange={(e) => set({ price: e.target.value })}
                      className={inputCls}
                    />
                  </label>
                  <label>
                    <span className={labelCls}>料金の決め方</span>
                    <select
                      name={`${kind}.pricingType`}
                      value={s.pricingType}
                      onChange={(e) => set({ pricingType: e.target.value as Offer["pricingType"] })}
                      className={selectCls}
                    >
                      <option value="per_stay">一律（1回あたり）</option>
                      <option value="per_hour">1時間ごと</option>
                    </select>
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-mist">
                  <span className={labelCls + " mb-0"}>対象</span>
                  {PURPOSES.map(([value, label]) => (
                    <label key={value} className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        name={`${kind}.purposes`}
                        value={value}
                        checked={s.purposes.includes(value)}
                        onChange={(e) => set({ purposes: e.target.checked ? [...s.purposes, value] : s.purposes.filter((p) => p !== value) })}
                        className="accent-amber"
                      />
                      {label}
                    </label>
                  ))}
                </div>
                {choices.length ? (
                  <p className="text-xs leading-6 text-mist">
                    お客様が選べる時刻：
                    <span className="text-paper">
                      {choices.map((c) => `${text.edge(c.time)}（${c.price ? `+${formatJPY(c.price)}` : "無料"}）`).join("、")}
                    </span>
                  </p>
                ) : null}
                <p className="text-[0.7rem] leading-5 text-fog">{text.rule}</p>
              </div>
            ) : (
              <p className="text-xs text-fog">提供していません。予約画面には表示されません。</p>
            )}
          </fieldset>
        );
      })}

      {problem ? (
        <p className="text-xs leading-5 text-danger">{problem}</p>
      ) : gap ? (
        <p className="text-xs leading-6 text-mist">
          宿泊が続く日に清掃に使える時間：<span className="text-paper">通常 {widthLabel(gap.usual)}</span>
          {gap.shortest < gap.usual ? <span className="text-paper">／アーリー・レイトがあるときは最短 {widthLabel(gap.shortest)}</span> : null}
        </p>
      ) : null}
      <p className="text-[0.7rem] leading-5 text-fog">
        変更は、これから入る予約に適用します。すでに入っている予約の時刻は変わりません。Airbnb など他の予約サイトの時刻は、各サイトで変更してください。
      </p>
      <SubmitButton>時刻の設定を保存</SubmitButton>
    </ActionForm>
  );
}
