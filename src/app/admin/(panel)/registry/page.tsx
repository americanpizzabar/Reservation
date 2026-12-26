import { Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { btnOutline, Empty, inputCls, labelCls, PageHeader, rowCls, selectCls, tableWrap, td, th } from "@/components/admin/ui";
import { listAllProperties, registryRows } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { countryOptions } from "@/lib/countries";
import { addDays, formatDate, isISODate, todayInTokyo } from "@/lib/dates";
import { isR2Enabled } from "@/lib/env";

export const metadata: Metadata = { title: "宿泊者名簿" };

export default async function RegistryPage({ searchParams }: PageProps<"/admin/registry">) {
  await requireAdmin();
  const sp = await searchParams;
  const today = todayInTokyo();
  const from = typeof sp.from === "string" && isISODate(sp.from) ? sp.from : addDays(today, -30);
  const to = typeof sp.to === "string" && isISODate(sp.to) ? sp.to : addDays(today, 60);
  const propertyId = typeof sp.property === "string" && sp.property ? sp.property : undefined;
  const includeCancelled = sp.includeCancelled === "1";
  const [props, rows] = await Promise.all([listAllProperties(), registryRows({ from, to, propertyId, includeCancelled })]);
  const countries = new Map(countryOptions("ja").map((c) => [c.code, c.name]));
  const qs = new URLSearchParams({ from, to, ...(propertyId ? { property: propertyId } : {}), ...(includeCancelled ? { includeCancelled: "1" } : {}) });
  const r2 = isR2Enabled();

  return (
    <>
      <PageHeader
        title="宿泊者名簿"
        description="旅館業法・住宅宿泊事業法に基づく宿泊者名簿です（氏名・住所・職業・国籍・旅券番号）。チェックアウトから3年間保管し、期限経過後は自動で匿名化されます。"
        actions={
          <a href={`/api/admin/registry?${qs.toString()}`} className={btnOutline}>
            <Download className="h-3.5 w-3.5" /> CSVをダウンロード
          </a>
        }
      />
      <form className="mb-6 grid gap-3 border border-line bg-ink-900 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto_auto]">
        <label>
          <span className={labelCls}>チェックイン（から）</span>
          <input type="date" name="from" defaultValue={from} className={inputCls} />
        </label>
        <label>
          <span className={labelCls}>チェックイン（まで）</span>
          <input type="date" name="to" defaultValue={to} className={inputCls} />
        </label>
        <label>
          <span className={labelCls}>物件</span>
          <select name="property" defaultValue={propertyId ?? ""} className={selectCls}>
            <option value="">すべて</option>
            {props.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-end gap-2 pb-3 text-xs text-mist">
          <input type="checkbox" name="includeCancelled" value="1" defaultChecked={includeCancelled} className="accent-amber" />
          キャンセル済みを含む
        </label>
        <div className="flex items-end">
          <button type="submit" className={`${btnOutline} w-full`}>
            表示
          </button>
        </div>
      </form>
      <p className="mb-3 text-xs text-fog">{rows.length}名</p>
      <div className={tableWrap}>
        <table className="w-full min-w-[1100px]">
          <thead>
            <tr>
              <th className={th}>チェックイン</th>
              <th className={th}>予約番号</th>
              <th className={th}>物件</th>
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
            {rows.length === 0 ? <Empty colSpan={10}>該当する宿泊者はいません</Empty> : null}
            {rows.map((r) => (
              <tr key={r.guest.id} className={rowCls}>
                <td className={`${td} whitespace-nowrap`}>
                  {formatDate(r.checkIn, "ja", { year: undefined })}
                  <span className="block text-xs text-fog">〜{formatDate(r.checkOut, "ja", { year: undefined, weekday: undefined })}</span>
                </td>
                <td className={`${td} whitespace-nowrap`}>
                  <Link href={`/admin/bookings/${r.bookingId}`} className="tabular-nums text-amber hover:underline">
                    {r.bookingCode}
                  </Link>
                  {r.status === "cancelled" ? <span className="block text-xs text-danger">キャンセル</span> : null}
                </td>
                <td className={`${td} text-xs`}>{r.propertyName}</td>
                <td className={`${td} whitespace-nowrap text-xs text-mist`}>{r.guest.isPrimary ? "代表者" : "同行者"}</td>
                <td className={td}>{r.guest.fullName}</td>
                <td className={`${td} whitespace-nowrap text-xs`}>{countries.get(r.guest.nationality) ?? r.guest.nationality}</td>
                <td className={`${td} text-xs`}>{r.guest.address}</td>
                <td className={`${td} text-xs`}>{r.guest.occupation}</td>
                <td className={`${td} tabular-nums text-xs`}>{r.guest.passportNumber ?? "—"}</td>
                <td className={`${td} text-xs`}>
                  {r.guest.passportImageR2Key ? (
                    r2 ? (
                      <a href={`/api/admin/passport/${r.guest.id}`} target="_blank" rel="noreferrer" className="text-amber hover:underline">
                        表示
                      </a>
                    ) : (
                      "保存済み"
                    )
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
