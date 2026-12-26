import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { btnPrimary, Empty, PageHeader, rowCls, tableWrap, td, th } from "@/components/admin/ui";
import { PROVIDER_LABEL } from "@/lib/admin/labels";
import { listAllProperties } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { formatJPY } from "@/lib/money";
import { getMediaForProperties, getSiteProperty, heroMedia } from "@/lib/properties";

export const metadata: Metadata = { title: "物件" };

export default async function AdminPropertiesPage() {
  await requireAdmin();
  const [props, siteProperty] = await Promise.all([listAllProperties(), getSiteProperty()]);
  const media = await getMediaForProperties(props.map((p) => p.id));
  return (
    <>
      <PageHeader
        title="物件"
        description="物件情報・写真・オプション・許可番号・同期設定を管理します。公開サイトに表示されるのは、公開中の物件のうち表示順がいちばん先の1件です。"
        actions={
          <Link href="/admin/properties/new" className={btnPrimary}>
            ＋ 物件を追加
          </Link>
        }
      />
      <div className={tableWrap}>
        <table className="w-full min-w-[900px]">
          <thead>
            <tr>
              <th className={th} />
              <th className={th}>物件名</th>
              <th className={th}>公開</th>
              <th className={th}>定員</th>
              <th className={th}>デフォルト単価</th>
              <th className={th}>同期方式</th>
              <th className={th}>最終同期</th>
              <th className={th} />
            </tr>
          </thead>
          <tbody>
            {props.length === 0 ? <Empty colSpan={8}>物件がありません</Empty> : null}
            {props.map((p) => {
              const hero = heroMedia(media.get(p.id) ?? []).day;
              return (
                <tr key={p.id} className={rowCls}>
                  <td className={`${td} w-24`}>
                    {hero ? (
                      <div className="relative h-12 w-20 overflow-hidden bg-ink-800">
                        <Image src={hero.url} alt="" fill sizes="80px" className="object-cover" />
                      </div>
                    ) : null}
                  </td>
                  <td className={td}>
                    <Link href={`/admin/properties/${p.id}`} className="font-medium hover:text-amber">
                      {p.name}
                    </Link>
                    <span className="block text-xs text-fog">{p.slug}</span>
                  </td>
                  <td className={td}>
                    {p.id === siteProperty?.id ? (
                      <span className="text-success">サイトに表示中</span>
                    ) : p.isPublished ? (
                      <span className="text-mist">公開中（サイトには出ません）</span>
                    ) : (
                      <span className="text-fog">非公開</span>
                    )}
                  </td>
                  <td className={`${td} tabular-nums`}>{p.maxGuests}名</td>
                  <td className={`${td} text-xs tabular-nums`}>
                    平日 {formatJPY(p.fallbackWeekdayPrice)}
                    <br />
                    週末 {formatJPY(p.fallbackWeekendPrice)}
                  </td>
                  <td className={`${td} text-xs`}>{PROVIDER_LABEL[p.syncProvider]}</td>
                  <td className={`${td} text-xs text-mist`}>
                    価格 {p.lastRatesSyncAt ? formatDateTime(p.lastRatesSyncAt, "ja") : "—"}
                    <br />
                    iCal {p.lastIcalSyncAt ? formatDateTime(p.lastIcalSyncAt, "ja") : "—"}
                  </td>
                  <td className={`${td} whitespace-nowrap text-xs`}>
                    <Link href={`/admin/properties/${p.id}`} className="text-amber hover:underline">
                      編集
                    </Link>
                    <span className="mx-2 text-fog">/</span>
                    <Link href={`/admin/calendar?property=${p.id}`} className="text-mist hover:text-amber">
                      カレンダー
                    </Link>
                    {p.id === siteProperty?.id ? (
                      <>
                        <span className="mx-2 text-fog">/</span>
                        <a href="/ja" target="_blank" rel="noreferrer" className="text-mist hover:text-amber">
                          サイトを表示
                        </a>
                      </>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
