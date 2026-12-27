import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  addMediaAction,
  deleteAddonAction,
  deleteMediaAction,
  regenerateIcalTokenAction,
  saveAddonAction,
  updateMediaAction,
} from "@/app/admin/_actions/properties";
import { CopyButton } from "@/components/admin/copy-button";
import { ActionForm, SubmitButton } from "@/components/admin/forms";
import { MediaUploader } from "@/components/admin/media-uploader";
import { PropertyForm } from "@/components/admin/property-form";
import { StayTimesForm } from "@/components/admin/stay-times-form";
import { btnGhost, btnOutline, Field, inputCls, labelCls, PageHeader, Panel, selectCls } from "@/components/admin/ui";
import type { Addon } from "@/db/schema";
import { MEDIA_CATEGORY_LABEL, PRICING_TYPE_LABEL, PURPOSE_LABEL } from "@/lib/admin/labels";
import { propertyDetail } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { getSiteUrl } from "@/lib/env";
import { getSiteProperty } from "@/lib/properties";
import type { StayTimeKind } from "@/lib/stay-times";
import { isPublicUploadEnabled } from "@/lib/storage";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "物件の編集" };

function AddonFields({ addon, propertyId }: { addon?: Addon; propertyId: string }) {
  return (
    <>
      <input type="hidden" name="propertyId" value={propertyId} />
      <input type="hidden" name="id" value={addon?.id ?? ""} />
      <div className="grid gap-3 md:grid-cols-4">
        <Field label="名称（日本語）">
          <input name="nameJa" defaultValue={addon?.nameJa} required className={inputCls} />
        </Field>
        <Field label="名称（英語）">
          <input name="nameEn" defaultValue={addon?.nameEn} required className={inputCls} />
        </Field>
        <Field label="料金（円・税込）">
          <input name="price" type="number" min={0} defaultValue={addon?.price ?? 0} className={inputCls} />
        </Field>
        <Field label="課金単位">
          <select name="pricingType" defaultValue={addon?.pricingType ?? "per_stay"} className={selectCls}>
            {Object.entries(PRICING_TYPE_LABEL).filter(([k]) => k !== "per_hour").map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="説明（日本語）" className="md:col-span-2">
          <input name="descriptionJa" defaultValue={addon?.descriptionJa ?? ""} className={inputCls} />
        </Field>
        <Field label="説明（英語）" className="md:col-span-2">
          <input name="descriptionEn" defaultValue={addon?.descriptionEn ?? ""} className={inputCls} />
        </Field>
        <Field label="単位名（日本語）" hint="数量単位の場合（例：1時間あたり）">
          <input name="unitLabelJa" defaultValue={addon?.unitLabelJa ?? ""} className={inputCls} />
        </Field>
        <Field label="単位名（英語）">
          <input name="unitLabelEn" defaultValue={addon?.unitLabelEn ?? ""} className={inputCls} />
        </Field>
        <Field label="最大数量">
          <input name="maxQuantity" type="number" min={1} max={99} defaultValue={addon?.maxQuantity ?? 1} className={inputCls} />
        </Field>
        <Field label="表示順">
          <input name="sortOrder" type="number" defaultValue={addon?.sortOrder ?? 100} className={inputCls} />
        </Field>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-mist">
        <span className={labelCls + " mb-0"}>対象</span>
        {Object.entries(PURPOSE_LABEL).map(([k, v]) => (
          <label key={k} className="flex items-center gap-1.5">
            <input type="checkbox" name="purposes" value={k} defaultChecked={addon ? addon.purposes.includes(k as never) : k === "stay"} className="accent-amber" />
            {v}
          </label>
        ))}
        <label className="flex items-center gap-1.5">
          <input type="checkbox" name="isActive" defaultChecked={addon?.isActive ?? true} className="accent-amber" />
          販売中
        </label>
      </div>
    </>
  );
}

export default async function EditPropertyPage({ params, searchParams }: PageProps<"/admin/properties/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  const [detail, siteProperty] = await Promise.all([propertyDetail(id), getSiteProperty()]);
  if (!detail) notFound();
  const { property, media } = detail;
  const addons = detail.addons.filter((a) => a.kind === "extra");
  const stayTimeOffers = detail.addons.filter((a) => a.kind !== "extra");
  const icalUrl = `${getSiteUrl()}/api/ical/${property.id}.ics?token=${property.icalExportToken}`;
  const uploadEnabled = isPublicUploadEnabled();

  return (
    <>
      <PageHeader
        title={property.name}
        description={sp.created ? "物件を登録しました。詳細を入力して「サイトに公開する」をオンにすると公開されます。" : `ID: ${property.id}`}
        actions={
          <>
            <Link href="/admin/properties" className="text-xs text-mist hover:text-amber">
              ← 物件一覧
            </Link>
            <Link href={`/admin/calendar?property=${property.id}`} className={btnOutline}>
              カレンダー
            </Link>
            {siteProperty?.id === property.id ? (
              <a href="/ja" target="_blank" rel="noreferrer" className={btnOutline}>
                サイトで表示
              </a>
            ) : null}
          </>
        }
      />

      <div className="grid gap-6 2xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <Panel title="チェックイン・チェックアウト">
            <StayTimesForm
              propertyId={property.id}
              times={{ checkIn: property.checkInTime, checkOut: property.checkOutTime }}
              offers={stayTimeOffers.map((a) => ({
                kind: a.kind as StayTimeKind,
                enabled: a.isActive,
                maxMinutes: a.maxMinutes ?? 60,
                price: a.price,
                pricingType: a.pricingType === "per_hour" ? "per_hour" : "per_stay",
                purposes: a.purposes,
              }))}
            />
          </Panel>
          <PropertyForm property={property} />
        </div>

        <div className="space-y-6">
          <Panel title="iCal エクスポート（Airbnb へ登録）">
            <p className="text-xs leading-6 text-mist">
              {property.syncProvider === "beds24"
                ? "Beds24 と連携中は使いません。予約と休止日は Beds24 を通して Airbnb などに伝わります。Airbnb にこのURLを登録している場合は外してください。"
                : "Airbnb の「カレンダーをインポート」にこのURLを登録すると、自社サイトの予約とオーナーブロックが Airbnb 側でブロックされます。"}
            </p>
            <div className="mt-3 break-all border border-line bg-ink-850 p-3 font-mono text-[0.7rem] text-paper">{icalUrl}</div>
            <div className="mt-3 flex items-center gap-4">
              <CopyButton value={icalUrl} label="URLをコピー" />
              <ActionForm action={regenerateIcalTokenAction}>
                <input type="hidden" name="id" value={property.id} />
                <SubmitButton className={btnGhost} confirm="URLを再発行すると、Airbnb に登録済みの旧URLは使えなくなります。よろしいですか？">
                  URLを再発行
                </SubmitButton>
              </ActionForm>
            </div>
          </Panel>

          <Panel title={`写真・動画（${media.length}）`}>
            <p className="mb-4 text-[0.7rem] leading-5 text-fog">
              ここの写真は、ギャラリーのページに並び順どおりに表示されます。「ヒーロー」に指定した画像のうち、並び順がいちばん先の1枚はトップページの最初に大きく表示されます（横長・長辺2400px以上を推奨）。初期設定のダイヤモンド富士の写真に限り、玄関サインの線画が重なります。トップの本文と部屋の紹介の写真は、サイトに組み込み済みのものを使います。
            </p>
            <div>
              <p className={labelCls}>写真・動画を追加</p>
              {uploadEnabled ? (
                <MediaUploader propertyId={property.id} />
              ) : (
                <ActionForm action={addMediaAction} className="space-y-3" resetOnSuccess>
                  <input type="hidden" name="propertyId" value={property.id} />
                  <Field label="画像URL" hint="R2 未設定のためURLで登録します（サイト内パス /... または R2 公開URL）">
                    <input name="url" required placeholder="/photos/lumina-fuji/living-fuji.jpg" className={inputCls} />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="カテゴリ">
                      <select name="category" defaultValue="living" className={selectCls}>
                        {Object.entries(MEDIA_CATEGORY_LABEL).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="並び順">
                      <input name="sortOrder" type="number" defaultValue={100} className={inputCls} />
                    </Field>
                    <Field label="代替テキスト（日本語）">
                      <input name="altJa" className={inputCls} />
                    </Field>
                    <Field label="代替テキスト（英語）">
                      <input name="altEn" className={inputCls} />
                    </Field>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-mist">
                    <input type="checkbox" name="isHero" className="accent-amber" /> ヒーローに使用
                  </label>
                  <SubmitButton>追加</SubmitButton>
                </ActionForm>
              )}
            </div>
            <details open={media.length <= 12} className="mt-6 border-t border-line pt-5">
              <summary className="cursor-pointer text-sm text-paper hover:text-amber">登録済みの写真・動画を編集（{media.length}点）</summary>
              <ul className="mt-5 space-y-4">
                {media.map((m) => (
                  <li key={m.id} className="grid grid-cols-[96px_1fr] gap-3 border-t border-line pt-4 first:border-t-0 first:pt-0">
                    <div className="relative h-16 w-24 overflow-hidden bg-ink-800">
                      {m.mediaType === "image" ? (
                        <Image src={m.url} alt={m.altJa ?? ""} fill sizes="96px" className="object-cover" />
                      ) : (
                        <span className="flex h-full items-center justify-center text-[0.65rem] text-mist">VIDEO</span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <ActionForm action={updateMediaAction} className="grid grid-cols-2 gap-2">
                        <input type="hidden" name="id" value={m.id} />
                        <select name="category" defaultValue={m.category} className={cn(selectCls, "h-9 text-xs")}>
                          {Object.entries(MEDIA_CATEGORY_LABEL).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                        <input name="sortOrder" type="number" defaultValue={m.sortOrder} className={cn(inputCls, "h-9 text-xs")} aria-label="並び順" />
                        <input name="altJa" defaultValue={m.altJa ?? ""} placeholder="代替テキスト（日）" className={cn(inputCls, "h-9 text-xs")} />
                        <input name="altEn" defaultValue={m.altEn ?? ""} placeholder="Alt text (EN)" className={cn(inputCls, "h-9 text-xs")} />
                        <label className="flex items-center gap-1.5 text-xs text-mist">
                          <input type="checkbox" name="isHero" defaultChecked={m.isHero} className="accent-amber" /> ヒーロー
                        </label>
                        <SubmitButton className={cn(btnOutline, "h-9")}>更新</SubmitButton>
                      </ActionForm>
                      <ActionForm action={deleteMediaAction} className="mt-1">
                        <input type="hidden" name="id" value={m.id} />
                        <SubmitButton className="cursor-pointer text-[0.7rem] text-fog hover:text-danger" confirm="この写真を削除しますか？">
                          削除
                        </SubmitButton>
                      </ActionForm>
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          </Panel>

          <Panel title={`オプション（${addons.length}）`}>
            <p className="mb-5 text-[0.7rem] leading-5 text-fog">アーリーチェックインとレイトチェックアウトは、「チェックイン・チェックアウト」の欄で設定します。</p>
            <div className="space-y-6">
              {addons.map((a) => (
                <div key={a.id} className="border-b border-line pb-6">
                  <ActionForm action={saveAddonAction}>
                    <AddonFields addon={a} propertyId={property.id} />
                    <div className="mt-3 flex items-center gap-3">
                      <SubmitButton className={btnOutline}>更新</SubmitButton>
                    </div>
                  </ActionForm>
                  <ActionForm action={deleteAddonAction} className="mt-2">
                    <input type="hidden" name="id" value={a.id} />
                    <SubmitButton className="cursor-pointer text-[0.7rem] text-fog hover:text-danger" confirm={`「${a.nameJa}」を削除しますか？`}>
                      削除
                    </SubmitButton>
                  </ActionForm>
                </div>
              ))}
              <div>
                <p className={labelCls}>オプションを追加</p>
                <ActionForm action={saveAddonAction} resetOnSuccess>
                  <AddonFields propertyId={property.id} />
                  <div className="mt-3">
                    <SubmitButton>追加</SubmitButton>
                  </div>
                </ActionForm>
              </div>
            </div>
          </Panel>
          <p className="text-[0.7rem] leading-5 text-fog">
            物件の削除は予約・会計データ保全のため管理画面からは行えません。販売を止める場合は「サイトに公開する」をオフにしてください。
          </p>
        </div>
      </div>
    </>
  );
}
