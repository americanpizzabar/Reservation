import type { Metadata } from "next";
import Link from "next/link";
import {
  BOOKING_STATUS_LABEL,
  BookingStatusBadge,
  btnOutline,
  Empty,
  inputCls,
  labelCls,
  PageHeader,
  PaymentStatusBadge,
  rowCls,
  selectCls,
  tableWrap,
  td,
  th,
} from "@/components/admin/ui";
import { BOOKING_STATUSES, type BookingStatus } from "@/db/schema";
import { BOOKINGS_PAGE_SIZE, listAllProperties, listBookings } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { formatDate, formatDateTime, isISODate } from "@/lib/dates";
import { formatJPY } from "@/lib/money";

export const metadata: Metadata = { title: "予約管理" };

const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export default async function AdminBookingsPage({ searchParams }: PageProps<"/admin/bookings">) {
  await requireAdmin();
  const sp = await searchParams;
  const status = (BOOKING_STATUSES as readonly string[]).includes(str(sp.status) ?? "") ? (str(sp.status) as BookingStatus) : "all";
  const filters = {
    q: str(sp.q)?.slice(0, 100),
    status,
    propertyId: str(sp.property) || undefined,
    from: isISODate(str(sp.from)) ? str(sp.from) : undefined,
    to: isISODate(str(sp.to)) ? str(sp.to) : undefined,
    page: Number(str(sp.page)) || 1,
  } as const;
  const [props, { rows, total, page }] = await Promise.all([listAllProperties(), listBookings(filters)]);
  const pages = Math.max(1, Math.ceil(total / BOOKINGS_PAGE_SIZE));
  const qs = (p: number) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: filters.q, status: filters.status === "all" ? undefined : filters.status, property: filters.propertyId, from: filters.from, to: filters.to })) {
      if (v) u.set(k, v);
    }
    u.set("page", String(p));
    return `?${u.toString()}`;
  };

  return (
    <>
      <PageHeader title="予約管理" description="自社サイト経由の予約一覧です。予約番号・氏名・メールで検索できます。" />
      <form className="mb-6 grid gap-3 border border-line bg-ink-900 p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto]">
        <label>
          <span className={labelCls}>キーワード</span>
          <input name="q" defaultValue={filters.q} placeholder="LMN-XXXXXX / 氏名 / メール" className={inputCls} />
        </label>
        <label>
          <span className={labelCls}>状態</span>
          <select name="status" defaultValue={status} className={selectCls}>
            <option value="all">すべて</option>
            {BOOKING_STATUSES.map((s) => (
              <option key={s} value={s}>
                {BOOKING_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className={labelCls}>物件</span>
          <select name="property" defaultValue={filters.propertyId ?? ""} className={selectCls}>
            <option value="">すべて</option>
            {props.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className={labelCls}>チェックイン（から）</span>
          <input type="date" name="from" defaultValue={filters.from} className={inputCls} />
        </label>
        <label>
          <span className={labelCls}>チェックイン（まで）</span>
          <input type="date" name="to" defaultValue={filters.to} className={inputCls} />
        </label>
        <div className="flex items-end">
          <button type="submit" className={`${btnOutline} w-full`}>
            絞り込む
          </button>
        </div>
      </form>

      <p className="mb-3 text-xs text-fog">
        {total}件中 {total ? (page - 1) * BOOKINGS_PAGE_SIZE + 1 : 0}–{Math.min(total, page * BOOKINGS_PAGE_SIZE)}件
      </p>
      <div className={tableWrap}>
        <table className="w-full min-w-[960px]">
          <thead>
            <tr>
              <th className={th}>予約番号</th>
              <th className={th}>物件</th>
              <th className={th}>代表者</th>
              <th className={th}>日程</th>
              <th className={th}>人数</th>
              <th className={`${th} text-right`}>合計</th>
              <th className={th}>状態</th>
              <th className={th}>受付日時</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? <Empty colSpan={8}>該当する予約はありません</Empty> : null}
            {rows.map(({ b, propertyName }) => (
              <tr key={b.id} className={rowCls}>
                <td className={`${td} whitespace-nowrap`}>
                  <Link href={`/admin/bookings/${b.id}`} className="font-medium tabular-nums text-amber hover:underline">
                    {b.bookingCode}
                  </Link>
                </td>
                <td className={td}>{propertyName}</td>
                <td className={td}>
                  {b.guestName}
                  <span className="block text-xs text-fog">{b.guestEmail}</span>
                </td>
                <td className={`${td} whitespace-nowrap`}>
                  {formatDate(b.checkIn, "ja")} 〜 {formatDate(b.checkOut, "ja", { year: undefined })}
                  <span className="block text-xs text-fog">{b.nights}泊</span>
                </td>
                <td className={`${td} tabular-nums`}>
                  {b.adults + b.children}名{b.children ? <span className="text-xs text-fog">（子{b.children}）</span> : null}
                </td>
                <td className={`${td} price text-right`}>
                  {formatJPY(b.grandTotal)}
                  {b.refundAmount ? <span className="block text-xs text-amber">返金 {formatJPY(b.refundAmount)}</span> : null}
                </td>
                <td className={td}>
                  <div className="flex flex-col items-start gap-1">
                    <BookingStatusBadge status={b.status} />
                    <PaymentStatusBadge status={b.paymentStatus} />
                  </div>
                </td>
                <td className={`${td} whitespace-nowrap text-xs text-mist`}>{formatDateTime(b.createdAt, "ja")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 ? (
        <div className="mt-5 flex items-center justify-center gap-4 text-sm">
          {page > 1 ? (
            <Link href={qs(page - 1)} className="text-mist hover:text-amber">
              ← 前へ
            </Link>
          ) : null}
          <span className="text-fog tabular-nums">
            {page} / {pages}
          </span>
          {page < pages ? (
            <Link href={qs(page + 1)} className="text-mist hover:text-amber">
              次へ →
            </Link>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
