import type { Metadata } from "next";
import Link from "next/link";
import { createPropertyAction } from "@/app/admin/_actions/properties";
import { ActionForm, SubmitButton } from "@/components/admin/forms";
import { Field, inputCls, PageHeader, Panel } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "物件を追加" };

export default async function NewPropertyPage() {
  await requireAdmin();
  return (
    <>
      <PageHeader
        title="物件を追加"
        description="基本情報を登録すると、詳細（写真・料金・ルール・許可番号・同期設定）を編集できます。登録直後は非公開です。"
        actions={
          <Link href="/admin/properties" className="text-xs text-mist hover:text-amber">
            ← 物件一覧
          </Link>
        }
      />
      <Panel className="max-w-3xl">
        <ActionForm action={createPropertyAction} className="grid gap-4 md:grid-cols-2">
          <Field label="物件名">
            <input name="name" required maxLength={80} placeholder="LUMINA ○○" className={inputCls} />
          </Field>
          <Field label="URLスラッグ" hint="半角英小文字・数字・ハイフン（例：lumina-hakone）">
            <input name="slug" required pattern="[a-z0-9](?:[a-z0-9\-]{0,58}[a-z0-9])?" className={inputCls} />
          </Field>
          <Field label="住所" className="md:col-span-2">
            <input name="address" required maxLength={300} className={inputCls} />
          </Field>
          <Field label="運営事業者名">
            <input name="entityName" required maxLength={120} className={inputCls} />
          </Field>
          <Field label="定員">
            <input name="maxGuests" type="number" min={1} max={50} defaultValue={6} required className={inputCls} />
          </Field>
          <Field label="デフォルト単価・平日（円）">
            <input name="fallbackWeekdayPrice" type="number" min={1000} step={100} defaultValue={50000} required className={inputCls} />
          </Field>
          <Field label="デフォルト単価・週末（円）">
            <input name="fallbackWeekendPrice" type="number" min={1000} step={100} defaultValue={65000} required className={inputCls} />
          </Field>
          <div className="md:col-span-2">
            <SubmitButton>登録して詳細を編集</SubmitButton>
          </div>
        </ActionForm>
      </Panel>
    </>
  );
}
