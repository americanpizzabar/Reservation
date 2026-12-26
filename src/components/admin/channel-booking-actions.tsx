import { dismissChannelIssueAction, registerInBeds24Action, retryChannelCancelAction } from "@/app/admin/_actions/beds24";
import type { Booking } from "@/db/schema";
import { todayInTokyo } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { ActionForm, SubmitButton } from "./forms";
import { btnGhost, btnOutline } from "./ui";

/** Beds24 とのやり取りが終わっていない予約への操作（登録・取消のやり直し・確認済みにする） */
export function ChannelBookingActions({ booking, linked, className }: { booking: Booking; linked: boolean; className?: string }) {
  const canRegister =
    linked && booking.status === "confirmed" && booking.checkIn >= todayInTokyo() && ["pending", "skipped", "failed", "settled"].includes(booking.channelPushStatus) && !booking.externalBookingId;
  const canRetryCancel = linked && booking.channelPushStatus === "cancel_pending";
  const canDismiss = Boolean(booking.channelIssue) || (canRegister && booking.channelPushStatus !== "settled");
  if (!canRegister && !canRetryCancel && !canDismiss) return null;
  const id = <input type="hidden" name="bookingId" value={booking.id} />;
  return (
    <div className={cn("flex flex-wrap items-start gap-x-4 gap-y-2", className)}>
      {canRegister ? (
        <ActionForm action={registerInBeds24Action}>
          {id}
          <SubmitButton className={btnOutline} pendingLabel="登録中…">
            Beds24に登録
          </SubmitButton>
        </ActionForm>
      ) : null}
      {canRetryCancel ? (
        <ActionForm action={retryChannelCancelAction}>
          {id}
          <SubmitButton className={btnOutline} pendingLabel="取消中…">
            Beds24の取消をやり直す
          </SubmitButton>
        </ActionForm>
      ) : null}
      {canDismiss ? (
        <ActionForm action={dismissChannelIssueAction} className="self-center">
          {id}
          <SubmitButton className={btnGhost}>確認済みにする</SubmitButton>
        </ActionForm>
      ) : null}
    </div>
  );
}
