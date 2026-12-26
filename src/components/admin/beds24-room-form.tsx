"use client";

import { useState } from "react";
import { saveBeds24RoomAction } from "@/app/admin/_actions/beds24";
import type { Beds24Room } from "@/lib/beds24/types";
import { formatJPY } from "@/lib/money";
import { ActionForm, SubmitButton } from "./forms";
import { labelCls, selectCls } from "./ui";

export type Beds24RoomChoice = { roomId: string; priceColumn: number; applyMinStay: boolean; useCleaningFee: boolean };

/** 使う部屋・料金・泊数の扱いを決めるフォーム（部屋を変えると、料金の選択肢も変わる） */
export function Beds24RoomForm({
  propertyId,
  rooms,
  current,
  siteCleaningFee,
  multiplier,
}: {
  propertyId: string;
  rooms: Beds24Room[];
  current: Beds24RoomChoice | null;
  siteCleaningFee: number;
  multiplier: number;
}) {
  const [picked, setPicked] = useState(current?.roomId ?? (rooms.length === 1 ? String(rooms[0].roomId) : ""));
  const [column, setColumn] = useState(current?.priceColumn ?? 1);
  // 一覧を読み直して部屋が変わっていたら、選び直してもらう
  const room = rooms.find((r) => String(r.roomId) === picked);
  const roomId = room ? picked : "";
  const rules = room?.priceRules.length ? room.priceRules : [{ id: 1, name: "", minStay: null, extraPerson: 0, extraChild: 0 }];
  const rule = rules.find((r) => r.id === column);

  const notices: string[] = [];
  if (room && column > 0 && room.currency && room.currency !== "JPY") {
    notices.push(`Beds24 の物件の通貨が ${room.currency} です。日本円（JPY）にするか、「サイトの料金設定を使う」を選んでください。`);
  }
  if (room && room.qty > 1) notices.push(`この部屋は、Beds24 で同じ部屋が ${room.qty} 室あることになっています。一棟貸しの場合は 1 室にしてください。`);
  if (rule && (rule.extraPerson > 0 || rule.extraChild > 0)) {
    notices.push("Beds24 で設定している追加人数料金は、サイトの料金には反映されません（サイトは人数にかかわらず1泊の料金です）。");
  }

  return (
    <ActionForm action={saveBeds24RoomAction} className="space-y-4">
      <input type="hidden" name="propertyId" value={propertyId} />
      <div className="grid gap-4">
        <label>
          <span className={labelCls}>Beds24 の部屋</span>
          <select name="roomId" required value={roomId} onChange={(e) => setPicked(e.target.value)} className={selectCls}>
            <option value="" disabled>
              選んでください
            </option>
            {rooms.map((r) => (
              <option key={r.roomId} value={r.roomId}>
                {r.propertyName} / {r.roomName}（ID {r.roomId}）
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className={labelCls}>1泊の料金</span>
          <select name="priceColumn" value={column} onChange={(e) => setColumn(Number(e.target.value))} className={selectCls}>
            {rules.map((r) => (
              <option key={r.id} value={r.id}>
                Beds24 の料金{r.id}
                {r.name ? `（${r.name}）` : ""}
              </option>
            ))}
            {column > 0 && !rule ? <option value={column}>Beds24 の料金{column}</option> : null}
            <option value={0}>サイトの料金設定を使う（空室だけ取り込む）</option>
          </select>
          <span className="mt-1 block text-[0.7rem] leading-5 text-fog">
            {column > 0
              ? `Beds24 の料金 × 自社サイト掛け率 ${multiplier} で販売します。料金が入っていない日は受け付けません。`
              : "カレンダーの上書き料金と、物件の設定にあるデフォルト単価で販売します。"}
          </span>
        </label>
      </div>

      <label className="flex items-start gap-2.5 text-sm text-mist">
        <input type="checkbox" name="applyMinStay" defaultChecked={current?.applyMinStay ?? false} className="mt-1 accent-amber" />
        <span>
          Beds24 の最低泊数を、サイトにも適用する
          <span className="block text-[0.7rem] leading-5 text-fog">
            オフのあいだは、Beds24 で2泊以上にしている日も、サイトでは1泊から予約できます（1泊単位で決めたいときは「カレンダー・料金」で設定）。
          </span>
        </span>
      </label>
      <label className="flex items-start gap-2.5 text-sm text-mist">
        <input type="checkbox" name="useCleaningFee" defaultChecked={current?.useCleaningFee ?? false} className="mt-1 accent-amber" />
        <span>
          清掃費も Beds24 の値を使う
          <span className="block text-[0.7rem] leading-5 text-fog">
            Beds24：{room?.cleaningFee != null ? formatJPY(room.cleaningFee) : "未設定"} ／ サイト：{formatJPY(siteCleaningFee)}
          </span>
        </span>
      </label>

      {notices.map((n) => (
        <p key={n} className="border-l-2 border-amber/60 pl-3 text-xs leading-6 text-amber">
          {n}
        </p>
      ))}
      <SubmitButton pendingLabel="取り込み中…">保存して取り込む</SubmitButton>
    </ActionForm>
  );
}
