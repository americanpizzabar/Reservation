import { Download, ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { resendConfirmationAction } from "@/app/admin/_actions/bookings";
import { ChannelBookingActions } from "@/components/admin/channel-booking-actions";
import { CancelBookingForm } from "@/components/admin/cancel-form";
import { CopyButton } from "@/components/admin/copy-button";
import { ActionForm, SubmitButton } from "@/components/admin/forms";
import { BookingStatusBadge, btnOutline, PageHeader, Panel, PaymentStatusBadge, rowCls, tableWrap, td, th } from "@/components/admin/ui";
import { channelPushLabel, isRegistering } from "@/lib/admin/labels";
import { requireAdmin } from "@/lib/auth";
import { refundPreview } from "@/lib/booking/cancel";
import { getBookingById, getBookingGuests, isReceiptAvailable } from "@/lib/booking/service";
import { countryOptions } from "@/lib/countries";
import { formatDate, formatDateTime } from "@/lib/dates";
import { portalUrl } from "@/lib/email/notifications";
import { isEmailEnabled, isR2Enabled, isStripeTestMode } from "@/lib/env";
import { formatJPY } from "@/lib/money";
import { getPropertyById } from "@/lib/properties";
import { bookingTimes } from "@/lib/stay-times";

export const metadata: Metadata = { title: "予約詳細" };

const PURPOSE = { stay: "宿泊", studio: "撮影利用", showroom: "ショールーム体験" } as const;
const SOURCE = { synced: "同期", override: "上書き", fallback: "デフォルト" } as const;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-4 border-t border-line py-2.5 text-sm first:border-t-0">
      <dt className="text-xs text-fog">{label}</dt>
      <dd className="min-w-0 break-words text-paper">{children}</dd>
    </div>
  );
}

export default async function AdminBookingDetail({ params, searchParams }: PageProps<"/admin/bookings/[id]">) {
  await requireAdmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const booking = await getBookingById(id);
  if (!booking) notFound();
  const [property, guests] = await Promise.all([getPropertyById(booking.propertyId), getBookingGuests(booking.id)]);
  if (!property) notFound();
  const countries = new Map(countryOptions("ja").map((c) => [c.code, c.name]));
  const preview = refundPreview(booking, property);
  const paid = booking.paymentStatus !== "unpaid";
  const breakdown = booking.priceBreakdown;
  const times = bookingTimes(booking, property);
  const testMode = isStripeTestMode();
  const portal = portalUrl(booking);

  return (
    <>
      <PageHeader
        title={`予約 ${booking.bookingCode}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <BookingStatusBadge status={booking.status} />
            <PaymentStatusBadge status={booking.paymentStatus} />
            <span>
              {property.name}・受付 {formatDateTime(booking.createdAt, "ja")}
            </span>
          </span>
        }
        actions={
          <>
            <Link href="/admin/bookings" className="text-xs text-mist hover:text-amber">
              ← 予約一覧
            </Link>
            {isReceiptAvailable(booking) ? (
              <a href={`/api/admin/bookings/${booking.id}/receipt`} className={btnOutline}>
                <Download className="h-3.5 w-3.5" /> 領収書PDF
              </a>
            ) : null}
            <a href={portal} target="_blank" rel="noreferrer" className={btnOutline}>
              ゲストページ <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </>
        }
      />

      {sp.cancelled === "1" && booking.status === "cancelled" ? (
        <p role="status" className="mb-6 border border-success/40 bg-success/10 px-4 py-3 text-sm text-success">
          予約をキャンセルしました。返金額 {formatJPY(booking.refundAmount)}
          {sp.notified === "1" ? "・ゲストへキャンセル通知を送信しました" : ""}
        </p>
      ) : null}

      {booking.refundPendingSince ? (
        <p className="mb-6 border border-danger/40 bg-danger/5 px-4 py-3 text-sm leading-6 text-mist">
          この予約は成立しなかったため、お支払い {formatJPY(booking.grandTotal)} の全額をお客様に返金します。返金はまだ終わっていません（{formatDateTime(booking.refundPendingSince, "ja")} から、自動でやり直しています）。
          急ぐ場合は、Stripe の画面で返金するか、「同期モニター」の「メンテナンス実行」を押してください。
        </p>
      ) : null}

      {isRegistering(booking) ? (
        <p className="mb-6 border border-amber/40 bg-amber/5 px-4 py-3 text-sm leading-6 text-mist">
          お客様はお支払いの入力を終えていて、Beds24 への登録を待っています。登録できしだい請求して、予約を確定します。30分たっても登録できなければ、請求せずに終えてお客様へ知らせます。
        </p>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <Panel title="宿泊情報">
            <dl>
              <Row label="物件">{property.name}</Row>
              <Row label="日程">
                {formatDate(booking.checkIn, "ja")} {times.checkIn} 〜 {formatDate(booking.checkOut, "ja")} {times.checkOut}（
                {booking.nights}泊）
              </Row>
              <Row label="人数">
                大人 {booking.adults}名・子ども {booking.children}名
              </Row>
              <Row label="利用目的">{PURPOSE[booking.purpose]}</Row>
              <Row label="オプション">
                {booking.selectedAddons.length
                  ? booking.selectedAddons.map((a) => `${a.nameJa} ×${a.quantity}（${formatJPY(a.total)}）`).join(" / ")
                  : "なし"}
              </Row>
              <Row label="ご要望">
                <span className="whitespace-pre-wrap">{booking.specialRequests || "—"}</span>
              </Row>
            </dl>
          </Panel>

          <Panel title="料金明細">
            <dl>
              <Row label="宿泊料">
                {formatJPY(booking.accommodationTotal)}
                {breakdown ? <span className="ml-2 text-xs text-fog">掛け率 ×{breakdown.multiplier}</span> : null}
              </Row>
              {breakdown ? (
                <Row label="日別単価">
                  <ul className="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
                    {breakdown.nights.map((n) => (
                      <li key={n.date} className="flex justify-between gap-3 tabular-nums">
                        <span className="text-mist">{formatDate(n.date, "ja", { year: undefined })}</span>
                        <span>
                          {formatJPY(n.price)} <span className="text-fog">（{SOURCE[n.source]}）</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </Row>
              ) : null}
              <Row label="清掃費">{formatJPY(booking.cleaningFee)}</Row>
              <Row label="オプション">{formatJPY(booking.addonsTotal)}</Row>
              <Row label="宿泊税等">{formatJPY(booking.taxTotal)}</Row>
              <Row label="合計（税込）">
                <span className="price text-lg">{formatJPY(booking.grandTotal)}</span>
                <span className="ml-2 text-xs text-fog">うち消費税 {formatJPY(booking.consumptionTaxIncluded)}</span>
              </Row>
            </dl>
          </Panel>

          <Panel title={`宿泊者名簿（${guests.length}名）`}>
            <div className={tableWrap}>
              <table className="w-full min-w-[760px]">
                <thead>
                  <tr>
                    <th className={th}>区分</th>
                    <th className={th}>氏名</th>
                    <th className={th}>国籍</th>
                    <th className={th}>住所</th>
                    <th className={th}>職業</th>
                    <th className={th}>旅券番号</th>
                    <th className={th}>旅券画像</th>
                  </tr>
                </thead>
                <tbody>
                  {guests
                    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
                    .map((g) => (
                      <tr key={g.id} className={rowCls}>
                        <td className={`${td} whitespace-nowrap text-xs text-mist`}>{g.isPrimary ? "代表者" : "同行者"}</td>
                        <td className={td}>
                          {g.fullName}
                          {g.isPrimary ? (
                            <span className="block text-xs text-fog">
                              {g.email} {g.phone}
                            </span>
                          ) : null}
                        </td>
                        <td className={`${td} whitespace-nowrap`}>{countries.get(g.nationality) ?? g.nationality}</td>
                        <td className={`${td} text-xs`}>{g.address}</td>
                        <td className={`${td} text-xs`}>{g.occupation}</td>
                        <td className={`${td} tabular-nums`}>{g.passportNumber ?? "—"}</td>
                        <td className={td}>
                          {g.passportImageR2Key ? (
                            isR2Enabled() ? (
                              <a href={`/api/admin/passport/${g.id}`} target="_blank" rel="noreferrer" className="text-xs text-amber hover:underline">
                                表示（5分間有効）
                              </a>
                            ) : (
                              <span className="text-xs text-fog">保存済み</span>
                            )
                          ) : (
                            <span className="text-xs text-fog">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[0.7rem] leading-5 text-fog">旅券画像の閲覧は監査ログ（同期モニター）に記録されます。名簿はチェックアウトから3年間保管後に自動で匿名化されます。</p>
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="決済">
            <dl>
              <Row label="決済方法">{booking.paymentMethod === "stripe" ? "Stripe（カード / Apple Pay / Google Pay）" : "デモ決済"}</Row>
              {booking.stripePaymentIntentId && booking.paymentMethod === "stripe" ? (
                <Row label="PaymentIntent">
                  <a
                    href={`https://dashboard.stripe.com/${testMode ? "test/" : ""}payments/${booking.stripePaymentIntentId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="break-all text-xs text-amber hover:underline"
                  >
                    {booking.stripePaymentIntentId}
                  </a>
                </Row>
              ) : null}
              <Row label="決済日時">{booking.paidAt ? formatDateTime(booking.paidAt, "ja") : "—"}</Row>
              <Row label="決済手数料">{booking.stripeFee != null ? formatJPY(booking.stripeFee) : "—"}</Row>
              <Row label="入金予定額">{booking.netAmount != null ? formatJPY(booking.netAmount) : "—"}</Row>
              <Row label="返金済み">{formatJPY(booking.refundAmount)}</Row>
              {booking.cancelledAt ? (
                <Row label="キャンセル">
                  {formatDateTime(booking.cancelledAt, "ja")}
                  {booking.cancellationReason ? <span className="block text-xs text-mist">{booking.cancellationReason}</span> : null}
                </Row>
              ) : null}
            </dl>
          </Panel>

          <Panel title="ゲスト連絡・チェックイン">
            <dl>
              <Row label="代表者">{booking.guestName}</Row>
              <Row label="メール">
                <a href={`mailto:${booking.guestEmail}`} className="hover:text-amber">
                  {booking.guestEmail}
                </a>
              </Row>
              <Row label="電話">{booking.guestPhone ?? "—"}</Row>
              <Row label="暗証番号">
                <span className="tabular-nums tracking-[0.3em]">{booking.checkinPin ?? "—"}</span>
                <span className="block text-[0.7rem] text-fog">ゲストページにはチェックイン当日のみ表示されます</span>
              </Row>
              <Row label="ゲストページ">
                <CopyButton value={portal} label="URLをコピー" />
              </Row>
              <Row label="確認メール">{booking.confirmationEmailSentAt ? `送信済み（${formatDateTime(booking.confirmationEmailSentAt, "ja")}）` : "未送信"}</Row>
              <Row label={property.syncProvider === "beds24" ? "Beds24" : "チャネル連携"}>
                {channelPushLabel(booking)}
                {booking.externalBookingId ? <span className="ml-2 text-xs text-fog">予約ID {booking.externalBookingId}</span> : null}
                {booking.channelIssue ? <span className="mt-1 block text-xs leading-5 text-danger">{booking.channelIssue}</span> : null}
                <ChannelBookingActions booking={booking} linked={property.syncProvider === "beds24"} className="mt-2" />
              </Row>
            </dl>
            {booking.status === "confirmed" ? (
              <ActionForm action={resendConfirmationAction} className="mt-4">
                <input type="hidden" name="bookingId" value={booking.id} />
                <SubmitButton className={btnOutline}>{isEmailEnabled() ? "確認メールを再送" : "確認メールを再送（メール未設定）"}</SubmitButton>
              </ActionForm>
            ) : null}
          </Panel>

          {booking.status !== "cancelled" && booking.status !== "expired" ? (
            <Panel title="キャンセル・返金">
              <CancelBookingForm
                // 支払いや返金があったら、入力中の返金額も新しい提案に戻す
                key={`${booking.paymentStatus}/${booking.refundAmount}`}
                bookingId={booking.id}
                bookingCode={booking.bookingCode}
                suggested={preview.refundAmount}
                refunded={booking.refundAmount}
                maxRefundable={preview.maxRefundable}
                daysBefore={preview.daysBefore}
                refundPercent={preview.refundPercent}
                paid={paid}
                confirmed={booking.status === "confirmed"}
                registering={isRegistering(booking)}
              />
            </Panel>
          ) : null}
        </div>
      </div>
    </>
  );
}
