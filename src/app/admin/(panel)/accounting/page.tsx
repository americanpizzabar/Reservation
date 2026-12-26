import { Download } from "lucide-react";
import type { Metadata } from "next";
import { btnPrimary, inputCls, labelCls, PageHeader, Panel, rowCls, selectCls, tableWrap, td, th } from "@/components/admin/ui";
import { listAllProperties, monthlySummary } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { firstOfMonth, lastOfMonth, todayInTokyo } from "@/lib/dates";
import { formatJPY } from "@/lib/money";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "会計・CSV" };

export default async function AccountingPage({ searchParams }: PageProps<"/admin/accounting">) {
  await requireAdmin();
  const sp = await searchParams;
  const propertyId = typeof sp.property === "string" && sp.property ? sp.property : undefined;
  const [props, summary] = await Promise.all([listAllProperties(), monthlySummary({ propertyId })]);
  const today = todayInTokyo();
  const total = summary.reduce(
    (a, m) => ({ count: a.count + m.count, gross: a.gross + m.gross, refunds: a.refunds + m.refunds, fees: a.fees + m.fees, net: a.net + m.net }),
    { count: 0, gross: 0, refunds: 0, fees: 0, net: 0 },
  );

  return (
    <>
      <PageHeader
        title="会計・CSV"
        description="会計ソフト取込用のCSV（UTF-8 BOM付き）を出力します。標準形式は予約ごとの明細、freee 形式は取引インポート形式です。"
      />
      <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
        <Panel title="CSVエクスポート">
          <form action="/api/admin/export" method="get" className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <label>
                <span className={labelCls}>期間（から）</span>
                <input type="date" name="from" defaultValue={firstOfMonth(today)} className={inputCls} />
              </label>
              <label>
                <span className={labelCls}>期間（まで）</span>
                <input type="date" name="to" defaultValue={lastOfMonth(today)} className={inputCls} />
              </label>
            </div>
            <label className="block">
              <span className={labelCls}>計上基準</span>
              <select name="basis" defaultValue="checkin" className={selectCls}>
                <option value="checkin">チェックイン日（役務提供日）</option>
                <option value="paid">決済日（入金ベース）</option>
              </select>
            </label>
            <label className="block">
              <span className={labelCls}>形式</span>
              <select name="format" defaultValue="standard" className={selectCls}>
                <option value="standard">標準（予約明細・税区分・手数料・返金）</option>
                <option value="freee">freee 取引インポート</option>
              </select>
            </label>
            <label className="block">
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
            <label className="flex items-center gap-2 text-xs text-mist">
              <input type="checkbox" name="includeUnpaid" value="1" className="accent-amber" /> 未決済の予約も含める
            </label>
            <button type="submit" className={`${btnPrimary} w-full`}>
              <Download className="h-4 w-4" /> CSVをダウンロード
            </button>
          </form>
          <p className="mt-4 text-[0.7rem] leading-5 text-fog">
            freee 形式では、宿泊料・清掃費・オプションを「売上高／課税売上10%（内税）」、宿泊税等を「預り金／対象外」、キャンセル料を「雑収入／対象外（不課税）」、決済手数料を「支払手数料／非課仕入」として出力します。勘定科目・税区分は税理士とご確認のうえ必要に応じて調整してください。
          </p>
        </Panel>

        <Panel
          title="月次サマリー（チェックイン月・決済済み）"
          actions={
            <form className="flex items-center gap-2">
              <select name="property" defaultValue={propertyId ?? ""} className={cn(selectCls, "h-8 text-xs")}>
                <option value="">全物件</option>
                {props.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button type="submit" className="cursor-pointer text-xs text-mist hover:text-amber">
                切替
              </button>
            </form>
          }
        >
          <div className={tableWrap}>
            <table className="w-full min-w-[640px]">
              <thead>
                <tr>
                  <th className={th}>月</th>
                  <th className={`${th} text-right`}>確定件数</th>
                  <th className={`${th} text-right`}>泊数</th>
                  <th className={`${th} text-right`}>売上（税込）</th>
                  <th className={`${th} text-right`}>返金</th>
                  <th className={`${th} text-right`}>決済手数料</th>
                  <th className={`${th} text-right`}>差引</th>
                </tr>
              </thead>
              <tbody>
                {summary.map((m) => (
                  <tr key={m.month} className={rowCls}>
                    <td className={`${td} tabular-nums`}>
                      {m.month.slice(0, 4)}年{Number(m.month.slice(5, 7))}月
                    </td>
                    <td className={`${td} price text-right`}>{m.count}</td>
                    <td className={`${td} price text-right`}>{m.nights}</td>
                    <td className={`${td} price text-right`}>{formatJPY(m.gross)}</td>
                    <td className={`${td} price text-right text-amber`}>{m.refunds ? `−${formatJPY(m.refunds)}` : "—"}</td>
                    <td className={`${td} price text-right text-mist`}>{m.fees ? `−${formatJPY(m.fees)}` : "—"}</td>
                    <td className={`${td} price text-right`}>{formatJPY(m.net)}</td>
                  </tr>
                ))}
                <tr className="border-t border-line-strong">
                  <td className={`${td} text-xs text-mist`}>合計</td>
                  <td className={`${td} price text-right`}>{total.count}</td>
                  <td className={td} />
                  <td className={`${td} price text-right`}>{formatJPY(total.gross)}</td>
                  <td className={`${td} price text-right text-amber`}>{total.refunds ? `−${formatJPY(total.refunds)}` : "—"}</td>
                  <td className={`${td} price text-right text-mist`}>{total.fees ? `−${formatJPY(total.fees)}` : "—"}</td>
                  <td className={`${td} price text-right`}>{formatJPY(total.net)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </>
  );
}
