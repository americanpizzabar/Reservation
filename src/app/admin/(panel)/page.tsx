import type { Metadata } from "next";
import Link from "next/link";
import { BookingStatusBadge, Empty, LogStatusBadge, PageHeader, Panel, Stat, rowCls, tableWrap, td, th } from "@/components/admin/ui";
import { securityAdvice } from "@/lib/admin/advice";
import { dashboardData } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatJPY } from "@/lib/money";

export const metadata: Metadata = { title: "ダッシュボード" };

const d = (v: string) => formatDate(v, "ja", { year: undefined });

export default async function AdminDashboard() {
  await requireAdmin();
  const data = await dashboardData();
  const monthLabel = `${Number(data.today.slice(5, 7))}月`;
  const advice = securityAdvice();

  return (
    <>
      <PageHeader
        title="ダッシュボード"
        description={`${formatDate(data.today, "ja")} 時点の予約・稼働・同期の状況です。`}
        actions={
          <Link href="/admin/calendar" className="text-xs tracking-[0.12em] text-amber hover:underline">
            カレンダーを開く →
          </Link>
        }
      />

      {advice.length ? (
        <Panel title="安全のためにおすすめする設定" className="mb-8 border-amber/60">
          <dl className="space-y-4 text-sm">
            {advice.map(({ name, reason }) => (
              <div key={name} className="grid gap-1 lg:grid-cols-[15rem_1fr] lg:gap-6">
                <dt className="break-all font-mono text-xs leading-6 text-amber">{name}</dt>
                <dd className="leading-6 text-mist">{reason}。</dd>
              </div>
            ))}
          </dl>
          <p className="mt-5 text-xs leading-6 text-fog">
            Vercel の Settings → Environment Variables で値を入れ、もう一度デプロイすると反映されます。鍵やパスワードは、メールやチャットに書かないでください。
          </p>
        </Panel>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label={`${monthLabel}の売上（返金控除後）`} value={formatJPY(data.revenue)} hint={`チェックイン基準・確定 ${data.confirmedCount}件`} />
        <Stat label="本日滞在中" value={`${data.inHouse.length}組`} />
        <Stat label="14日以内のチェックイン" value={`${data.upcoming.length}件`} />
        <Stat label="決済手続き中（仮ロック）" value={`${data.activeHolds}件`} tone={data.activeHolds ? "amber" : undefined} />
        <Stat
          label="未対応のお問い合わせ"
          value={`${data.newInquiries}件`}
          tone={data.newInquiries ? "amber" : undefined}
          hint={
            <Link href="/admin/inquiries" className="hover:text-amber">
              一覧を見る →
            </Link>
          }
        />
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Panel title="今後のチェックイン（14日以内）">
          <div className={tableWrap}>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={th}>チェックイン</th>
                  <th className={th}>物件</th>
                  <th className={th}>代表者</th>
                  <th className={th}>人数</th>
                  <th className={th}>泊数</th>
                  <th className={th}>状態</th>
                </tr>
              </thead>
              <tbody>
                {data.upcoming.length === 0 ? <Empty colSpan={6}>予定はありません</Empty> : null}
                {data.upcoming.map(({ b, propertyName }) => (
                  <tr key={b.id} className={rowCls}>
                    <td className={td}>
                      <Link href={`/admin/bookings/${b.id}`} className="hover:text-amber">
                        {d(b.checkIn)}
                      </Link>
                      {b.checkInTime ? <span className="ml-2 text-xs text-fog tabular-nums">{b.checkInTime}〜</span> : null}
                    </td>
                    <td className={td}>{propertyName}</td>
                    <td className={td}>
                      <Link href={`/admin/bookings/${b.id}`} className="hover:text-amber">
                        {b.guestName}
                      </Link>
                      <span className="ml-2 text-xs text-fog tabular-nums">{b.bookingCode}</span>
                    </td>
                    <td className={`${td} tabular-nums`}>{b.adults + b.children}名</td>
                    <td className={`${td} tabular-nums`}>{b.nights}泊</td>
                    <td className={td}>
                      <BookingStatusBadge status={b.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.inHouse.length ? (
            <div className="mt-5">
              <p className="text-[0.68rem] tracking-[0.16em] text-fog">本日滞在中</p>
              <ul className="mt-2 space-y-1 text-sm">
                {data.inHouse.map(({ b, propertyName }) => (
                  <li key={b.id}>
                    <Link href={`/admin/bookings/${b.id}`} className="hover:text-amber">
                      {propertyName} — {b.guestName}様（〜{d(b.checkOut)}
                      {b.checkOutTime ? ` ${b.checkOutTime}` : ""}）
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Panel>

        <div className="space-y-6">
          <Panel title={`${monthLabel}の稼働率`}>
            <ul className="space-y-4">
              {data.occupancy.map((o) => (
                <li key={o.property.id}>
                  <div className="flex items-baseline justify-between text-sm">
                    <span>{o.property.name}</span>
                    <span className="price text-paper">{Math.round(o.rate * 100)}%</span>
                  </div>
                  <div className="mt-2 flex h-1.5 overflow-hidden bg-ink-700">
                    <div className="bg-amber" style={{ width: `${o.sellable ? (o.direct / o.sellable) * 100 : 0}%` }} title="自社予約" />
                    <div className="bg-mist/50" style={{ width: `${o.sellable ? (o.external / o.sellable) * 100 : 0}%` }} title="他チャネル" />
                  </div>
                  <p className="mt-1 text-[0.7rem] text-fog">
                    自社 {o.direct}泊 / 他チャネル {o.external}泊 / 販売可能 {o.sellable}日
                  </p>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel
            title="同期エラー（24時間以内）"
            actions={
              <Link href="/admin/sync" className="text-xs text-mist hover:text-amber">
                同期モニター →
              </Link>
            }
          >
            {data.recentErrors.length === 0 ? (
              <p className="text-sm text-success">エラーはありません</p>
            ) : (
              <ul className="space-y-3">
                {data.recentErrors.map((log) => (
                  <li key={log.id} className="text-xs leading-5">
                    <div className="flex items-center gap-2">
                      <LogStatusBadge status={log.status} />
                      <span className="text-fog">{formatDateTime(log.executedAt, "ja")}</span>
                    </div>
                    <p className="mt-1 text-mist">{log.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
