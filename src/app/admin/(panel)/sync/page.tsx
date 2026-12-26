import type { Metadata } from "next";
import Link from "next/link";
import { runMaintenanceAction, syncNowAction } from "@/app/admin/_actions/sync";
import { CopyButton } from "@/components/admin/copy-button";
import { ActionForm, SubmitButton } from "@/components/admin/forms";
import { btnOutline, btnPrimary, Empty, LogStatusBadge, PageHeader, Panel, rowCls, selectCls, tableWrap, td, th } from "@/components/admin/ui";
import { PROVIDER_LABEL } from "@/lib/admin/labels";
import { listAllProperties, syncLogsList } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { getChannelAdapter } from "@/lib/channel-sync";
import { formatDateTime } from "@/lib/dates";
import { getSiteUrl } from "@/lib/env";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "同期モニター" };

const TYPE_LABEL: Record<string, string> = {
  rates: "空室・料金",
  ical_import: "iCal取込",
  quote_verify: "決済前検証",
  push_booking: "予約登録",
  cancel_booking: "予約取消",
  maintenance: "メンテナンス",
  email: "メール",
  audit: "操作ログ",
};

function ago(date: Date | null) {
  if (!date) return "未実行";
  const min = Math.round((Date.now() - date.getTime()) / 60_000);
  if (min < 1) return "たった今";
  if (min < 60) return `${min}分前`;
  if (min < 60 * 48) return `${Math.round(min / 60)}時間前`;
  return `${Math.round(min / 1440)}日前`;
}

export default async function SyncMonitorPage({ searchParams }: PageProps<"/admin/sync">) {
  await requireAdmin();
  const sp = await searchParams;
  const status = sp.status === "error" || sp.status === "warning" || sp.status === "success" ? sp.status : undefined;
  const propertyId = typeof sp.property === "string" && sp.property ? sp.property : undefined;
  const [props, logs] = await Promise.all([listAllProperties(), syncLogsList({ status, propertyId })]);
  const names = new Map(props.map((p) => [p.id, p.name]));
  const issues = new Map(await Promise.all(props.map(async (p) => [p.id, await getChannelAdapter(p).configurationIssue(p.externalPropertyId)] as const)));
  const site = getSiteUrl();

  return (
    <>
      <PageHeader
        title="同期モニター"
        description={
          props.some((p) => p.syncProvider === "beds24")
            ? "Beds24 からの空室・料金の取り込み、決済前の空室確認、予約の登録と取消の実行状況です。変更通知を受けたときと、カレンダーが開かれたとき（10分以上たっている場合）に取り込みます。失敗が続くとオーナーへメールで知らせます。"
            : "Airbnb 価格ミラーリング・iCal 取込・決済前ライブ検証の実行状況です。失敗時は直近の同期価格、それも無い日はデフォルト単価で販売を継続し、オーナーへメール通知します。"
        }
        actions={
          <>
            <ActionForm action={syncNowAction}>
              <input type="hidden" name="propertyId" value="all" />
              <input type="hidden" name="types" value="rates,ical" />
              <SubmitButton className={btnPrimary} pendingLabel="同期中…">
                全物件を今すぐ同期
              </SubmitButton>
            </ActionForm>
            <ActionForm action={runMaintenanceAction}>
              <SubmitButton className={btnOutline} pendingLabel="実行中…">
                メンテナンス実行
              </SubmitButton>
            </ActionForm>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        {props.map((p) => {
          const issue = issues.get(p.id);
          const beds24 = p.syncProvider === "beds24";
          const ratesStale = !p.lastRatesSyncAt || Date.now() - p.lastRatesSyncAt.getTime() > 7 * 3600_000;
          const icalStale = Boolean(p.airbnbIcalUrl) && !beds24 && (!p.lastIcalSyncAt || Date.now() - p.lastIcalSyncAt.getTime() > 30 * 60_000);
          const icalUrl = `${site}/api/ical/${p.id}.ics?token=${p.icalExportToken}`;
          return (
            <Panel key={p.id} title={p.name}>
              <dl className="grid grid-cols-[110px_1fr] gap-y-2 text-sm">
                <dt className="text-xs text-fog">同期方式</dt>
                <dd>{PROVIDER_LABEL[p.syncProvider]}</dd>
                <dt className="text-xs text-fog">{beds24 ? "空室・料金" : "価格同期"}</dt>
                <dd className={ratesStale && p.syncProvider !== "manual" ? "text-amber" : ""}>
                  {p.syncProvider === "manual" ? "—（手動運用）" : `${ago(p.lastRatesSyncAt)}${p.lastRatesSyncAt ? `（${formatDateTime(p.lastRatesSyncAt, "ja")}）` : ""}`}
                </dd>
                {beds24 ? null : (
                  <>
                    <dt className="text-xs text-fog">iCal 取込</dt>
                    <dd className={icalStale ? "text-amber" : ""}>
                      {p.airbnbIcalUrl || p.syncProvider === "mock" ? `${ago(p.lastIcalSyncAt)}${p.lastIcalSyncAt ? `（${formatDateTime(p.lastIcalSyncAt, "ja")}）` : ""}` : "iCal URL 未設定"}
                    </dd>
                    <dt className="text-xs text-fog">iCal 出力</dt>
                    <dd>
                      <CopyButton value={icalUrl} label="エクスポートURLをコピー" />
                    </dd>
                  </>
                )}
              </dl>
              {issue ? <p className="mt-3 text-xs text-danger">設定の不足：{issue}</p> : null}
              <div className="mt-4 flex flex-wrap gap-2">
                {(beds24
                  ? [["rates", "今すぐ取り込む"]]
                  : [
                      ["rates,ical", "すべて同期"],
                      ["rates", "価格のみ"],
                      ["ical", "iCalのみ"],
                    ]
                ).map(([types, label]) => (
                  <ActionForm key={types} action={syncNowAction}>
                    <input type="hidden" name="propertyId" value={p.id} />
                    <input type="hidden" name="types" value={types} />
                    <SubmitButton className={btnOutline} pendingLabel="同期中…">
                      {label}
                    </SubmitButton>
                  </ActionForm>
                ))}
                {beds24 ? (
                  <Link href="/admin/beds24" className={btnOutline}>
                    Beds24連携の設定
                  </Link>
                ) : null}
              </div>
            </Panel>
          );
        })}
      </div>

      <div className="mb-3 mt-10 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-xs tracking-[0.2em] text-amber">実行ログ（直近150件）</h2>
        <form className="flex items-center gap-2">
          <select name="property" defaultValue={propertyId ?? ""} className={cn(selectCls, "h-9 text-xs")}>
            <option value="">全物件</option>
            {props.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select name="status" defaultValue={status ?? ""} className={cn(selectCls, "h-9 text-xs")}>
            <option value="">すべての結果</option>
            <option value="error">エラー</option>
            <option value="warning">警告</option>
            <option value="success">成功</option>
          </select>
          <button type="submit" className={cn(btnOutline, "h-9")}>
            絞り込む
          </button>
        </form>
      </div>
      <div className={tableWrap}>
        <table className="w-full min-w-[900px]">
          <thead>
            <tr>
              <th className={th}>日時</th>
              <th className={th}>物件</th>
              <th className={th}>種別</th>
              <th className={th}>結果</th>
              <th className={th}>内容</th>
              <th className={`${th} text-right`}>所要</th>
            </tr>
          </thead>
          <tbody>
            {logs.length === 0 ? <Empty colSpan={6}>ログはありません</Empty> : null}
            {logs.map((log) => (
              <tr key={log.id} className={rowCls}>
                <td className={`${td} whitespace-nowrap text-xs text-mist`}>{formatDateTime(log.executedAt, "ja")}</td>
                <td className={`${td} whitespace-nowrap text-xs`}>{log.propertyId ? (names.get(log.propertyId) ?? "—") : "全体"}</td>
                <td className={`${td} whitespace-nowrap text-xs`}>
                  {TYPE_LABEL[log.syncType] ?? log.syncType}
                  <span className="block text-[0.65rem] text-fog">{log.provider}</span>
                </td>
                <td className={td}>
                  <LogStatusBadge status={log.status} />
                </td>
                <td className={`${td} text-xs leading-5 text-mist`}>{log.message}</td>
                <td className={`${td} text-right text-xs tabular-nums text-fog`}>{log.durationMs != null ? `${log.durationMs}ms` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
