import type { Metadata } from "next";
import Link from "next/link";
import { updateInquiryStatusAction } from "@/app/admin/_actions/inquiries";
import { Empty, PageHeader, rowCls, tableWrap, td, th } from "@/components/admin/ui";
import { PURPOSE_LABEL } from "@/lib/admin/labels";
import { listInquiries } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "お問い合わせ" };

const STATUS = { new: "未対応", in_progress: "対応中", closed: "完了" } as const;

export default async function InquiriesPage({ searchParams }: PageProps<"/admin/inquiries">) {
  await requireAdmin();
  const sp = await searchParams;
  const status = sp.status === "new" || sp.status === "in_progress" || sp.status === "closed" ? sp.status : undefined;
  const rows = await listInquiries(status);

  return (
    <>
      <PageHeader title="お問い合わせ" description="撮影利用・ショールーム体験・その他のお問い合わせです。返信はメールで行い、状態を更新してください。" />
      <div className="mb-4 flex gap-4 text-sm">
        {[
          [undefined, "すべて"],
          ["new", "未対応"],
          ["in_progress", "対応中"],
          ["closed", "完了"],
        ].map(([key, label]) => (
          <Link
            key={label}
            href={key ? `/admin/inquiries?status=${key}` : "/admin/inquiries"}
            className={cn("pb-1", status === key ? "border-b border-amber text-paper" : "text-mist hover:text-paper")}
          >
            {label}
          </Link>
        ))}
      </div>
      <div className={tableWrap}>
        <table className="w-full min-w-[960px]">
          <thead>
            <tr>
              <th className={th}>受信日時</th>
              <th className={th}>物件・目的</th>
              <th className={th}>お名前</th>
              <th className={th}>連絡先</th>
              <th className={th}>希望日</th>
              <th className={th}>内容</th>
              <th className={th}>状態</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? <Empty colSpan={7}>お問い合わせはありません</Empty> : null}
            {rows.map(({ i, propertyName }) => (
              <tr key={i.id} className={rowCls}>
                <td className={`${td} whitespace-nowrap text-xs text-mist`}>{formatDateTime(i.createdAt, "ja")}</td>
                <td className={`${td} text-xs`}>
                  {propertyName ?? "—"}
                  <span className="block text-amber">{PURPOSE_LABEL[i.purpose]}</span>
                </td>
                <td className={td}>
                  {i.name}
                  {i.company ? <span className="block text-xs text-fog">{i.company}</span> : null}
                  <span className="block text-[0.65rem] text-fog">{i.locale === "en" ? "English" : "日本語"}</span>
                </td>
                <td className={`${td} text-xs`}>
                  <a href={`mailto:${i.email}`} className="text-amber hover:underline">
                    {i.email}
                  </a>
                  {i.phone ? <span className="block text-mist">{i.phone}</span> : null}
                </td>
                <td className={`${td} whitespace-nowrap text-xs`}>{i.preferredDate ?? "—"}</td>
                <td className={`${td} max-w-md text-xs leading-5 text-mist`}>
                  <details>
                    <summary className="cursor-pointer text-paper">{i.message.slice(0, 40)}{i.message.length > 40 ? "…" : ""}</summary>
                    <p className="mt-2 whitespace-pre-wrap">{i.message}</p>
                  </details>
                </td>
                <td className={td}>
                  {/* key に状態を含め、更新後の React フォームリセットで古い既定値に戻らないようにする */}
                  <form key={`${i.id}:${i.status}`} action={updateInquiryStatusAction} className="flex items-center gap-1">
                    <input type="hidden" name="id" value={i.id} />
                    <select
                      name="status"
                      defaultValue={i.status}
                      className="h-8 border border-line bg-ink-850 px-2 text-xs text-paper"
                      aria-label="状態"
                    >
                      {Object.entries(STATUS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                    <button type="submit" className="cursor-pointer px-2 text-xs text-mist hover:text-amber">
                      更新
                    </button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
