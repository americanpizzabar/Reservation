"use client";

import { useState } from "react";
import { cancelBookingAction } from "@/app/admin/_actions/bookings";
import { formatJPY } from "@/lib/money";
import { ActionForm, SubmitButton } from "./forms";
import { btnDanger, inputCls, labelCls, textareaCls } from "./ui";

export function CancelBookingForm({
  bookingId,
  bookingCode,
  suggested,
  refunded,
  maxRefundable,
  daysBefore,
  refundPercent,
  paid,
  confirmed,
  registering,
}: {
  bookingId: string;
  bookingCode: string;
  /** 規定に沿って、これから返す額 */
  suggested: number;
  /** すでに返金した額 */
  refunded: number;
  maxRefundable: number;
  daysBefore: number;
  refundPercent: number;
  paid: boolean;
  confirmed: boolean;
  /** 支払いの入力が済み、Beds24 への登録を待っている */
  registering: boolean;
}) {
  const [amount, setAmount] = useState(paid ? suggested : 0);
  return (
    <ActionForm action={cancelBookingAction} className="space-y-4">
      <input type="hidden" name="bookingId" value={bookingId} />
      <input type="hidden" name="paidBefore" value={paid ? "1" : "0"} />
      <input type="hidden" name="refundedBefore" value={refunded} />
      {paid ? (
        <p className="text-xs leading-6 text-mist">
          チェックイン{daysBefore >= 0 ? `${daysBefore}日前` : "日を経過"}・宿泊料等の返金率 {refundPercent}% → 規定返金額{" "}
          <span className="text-paper">{formatJPY(suggested)}</span>（清掃費・宿泊税等の返金規定を含む／
          {refunded > 0 ? `返金済みの ${formatJPY(refunded)} を差し引いた額／` : ""}返金可能上限 {formatJPY(maxRefundable)}）
        </p>
      ) : (
        <p className="text-xs leading-6 text-mist">
          {registering ? "まだ請求していません。キャンセルすると、カードの利用枠を取り消し、請求せずに終えます。" : "未決済の予約です。キャンセルすると日程の仮ロックを解放します。"}
        </p>
      )}
      <label className="block">
        <span className={labelCls}>返金額（円）</span>
        <input
          name="refundAmount"
          type="number"
          min={0}
          max={maxRefundable}
          step={1}
          value={amount}
          disabled={!paid}
          onChange={(e) => setAmount(Math.max(0, Math.min(maxRefundable, Math.floor(Number(e.target.value) || 0))))}
          className={`${inputCls} tabular-nums`}
        />
      </label>
      <label className="block">
        <span className={labelCls}>キャンセル理由（社内記録）</span>
        <textarea name="reason" maxLength={500} className={textareaCls} placeholder="例：ゲスト都合（電話連絡あり）" />
      </label>
      <label className="flex items-center gap-2 text-xs text-mist">
        <input type="checkbox" name="notifyGuest" defaultChecked={confirmed} className="accent-amber" />
        ゲストにキャンセル通知メールを送る
      </label>
      <SubmitButton
        className={`${btnDanger} w-full`}
        confirm={`予約 ${bookingCode} をキャンセルし、${formatJPY(paid ? amount : 0)} を返金します。よろしいですか？（取り消せません）`}
      >
        キャンセルを実行{paid ? `（返金 ${formatJPY(amount)}）` : ""}
      </SubmitButton>
    </ActionForm>
  );
}
