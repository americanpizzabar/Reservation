import type { Metadata } from "next";
import Link from "next/link";
import { AdminCalendar } from "@/components/admin/admin-calendar";
import { btnOutline, PageHeader, selectCls } from "@/components/admin/ui";
import { adminCalendarMonth, listAllProperties } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { addMonths, diffDays, firstOfMonth, formatDateTime, isISODate, todayInTokyo } from "@/lib/dates";
import { formatJPY } from "@/lib/money";

export const metadata: Metadata = { title: "カレンダー・料金" };

export default async function AdminCalendarPage({ searchParams }: PageProps<"/admin/calendar">) {
  await requireAdmin();
  const sp = await searchParams;
  const props = await listAllProperties();
  if (props.length === 0) {
    return (
      <>
        <PageHeader title="カレンダー・料金" />
        <p className="text-sm text-fog">物件が登録されていません。</p>
      </>
    );
  }
  const property = props.find((p) => p.id === sp.property) ?? props[0];
  const today = todayInTokyo();
  const requested = `${sp.month}-01`;
  const month = isISODate(requested) && Math.abs(diffDays(today, requested)) < 3660 ? requested : firstOfMonth(today);
  const days = await adminCalendarMonth(property, month);
  const link = (m: string) => `/admin/calendar?property=${property.id}&month=${m.slice(0, 7)}`;
  const label = `${month.slice(0, 4)}年${Number(month.slice(5, 7))}月`;

  return (
    <>
      <PageHeader
        title="カレンダー・料金"
        description="同期価格・手動上書き・オーナーブロック・他チャネル予約を一元管理します。料金の優先順位は「手動上書き ＞ 同期価格×掛け率 ＞ デフォルト単価」です。"
      />
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <form className="flex items-end gap-2">
          <label>
            <span className="mb-1.5 block text-[0.68rem] tracking-[0.14em] text-mist">物件</span>
            <select name="property" defaultValue={property.id} className={`${selectCls} min-w-56`}>
              {props.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <input type="hidden" name="month" value={month.slice(0, 7)} />
          <button type="submit" className={btnOutline}>
            表示
          </button>
        </form>
        <div className="flex items-center gap-4">
          <Link href={link(addMonths(month, -1))} className="text-sm text-mist hover:text-amber">
            ← 前月
          </Link>
          <span className="font-display text-2xl">{label}</span>
          <Link href={link(addMonths(month, 1))} className="text-sm text-mist hover:text-amber">
            翌月 →
          </Link>
          {month !== firstOfMonth(today) ? (
            <Link href={link(firstOfMonth(today))} className="text-xs text-fog hover:text-amber">
              今月
            </Link>
          ) : null}
        </div>
      </div>
      <div className="mb-5 flex flex-wrap gap-x-6 gap-y-1 text-xs text-mist">
        <span>掛け率 ×{property.directRateMultiplier}</span>
        <span>
          デフォルト単価 平日 {formatJPY(property.fallbackWeekdayPrice)} / 週末・祝前日 {formatJPY(property.fallbackWeekendPrice)}
        </span>
        <span>最低泊数（既定） {property.minNightsDefault}泊</span>
        {property.syncProvider === "beds24" ? (
          <span>Beds24 からの取り込み {property.lastRatesSyncAt ? formatDateTime(property.lastRatesSyncAt, "ja") : "未実行"}</span>
        ) : (
          <>
            <span>価格同期 {property.lastRatesSyncAt ? formatDateTime(property.lastRatesSyncAt, "ja") : "未実行"}</span>
            <span>iCal取込 {property.lastIcalSyncAt ? formatDateTime(property.lastIcalSyncAt, "ja") : "未実行"}</span>
          </>
        )}
      </div>
      <AdminCalendar key={`${property.id}-${month}`} propertyId={property.id} days={days} today={today} beds24={property.syncProvider === "beds24"} />
    </>
  );
}
