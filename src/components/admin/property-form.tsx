import type { Property } from "@/db/schema";
import { updatePropertyAction } from "@/app/admin/_actions/properties";
import { LICENSE_LABEL, PROVIDER_LABEL } from "@/lib/admin/labels";
import { AMENITIES } from "@/lib/amenities";
import { normalizePolicy } from "@/lib/cancellation";
import { isDemoMode } from "@/lib/env";
import { ActionForm, SubmitButton } from "./forms";
import { PolicyEditor } from "./policy-editor";
import { inputCls, labelCls, selectCls, textareaCls } from "./ui";

type InputProps = { name: keyof Property & string; label: string; hint?: string; className?: string };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="border border-line bg-ink-900 p-5">
      <legend className="px-2 text-xs tracking-[0.2em] text-amber">{title}</legend>
      <div className="grid gap-4 md:grid-cols-2">{children}</div>
    </fieldset>
  );
}

export function PropertyForm({ property }: { property: Property }) {
  const v = (k: keyof Property) => {
    const x = property[k];
    return x == null ? "" : String(x);
  };
  const Text = ({ name, label, hint, className, type = "text", step }: InputProps & { type?: string; step?: string }) => (
    <label className={className}>
      <span className={labelCls}>{label}</span>
      <input name={name} type={type} step={step} defaultValue={v(name)} className={inputCls} />
      {hint ? <span className="mt-1 block text-[0.7rem] leading-5 text-fog">{hint}</span> : null}
    </label>
  );
  const Area = ({ name, label, hint, rows = 4 }: InputProps & { rows?: number }) => (
    <label className="md:col-span-1">
      <span className={labelCls}>{label}</span>
      <textarea name={name} defaultValue={v(name)} rows={rows} className={textareaCls} />
      {hint ? <span className="mt-1 block text-[0.7rem] leading-5 text-fog">{hint}</span> : null}
    </label>
  );

  return (
    <ActionForm action={updatePropertyAction} className="space-y-6">
      <input type="hidden" name="id" value={property.id} />

      <Section title="基本情報">
        <Text name="name" label="物件名" />
        <Text name="slug" label="URLスラッグ" hint={`予約画面のURL：/book/${property.slug}`} />
        <Text name="taglineJa" label="キャッチコピー（日本語）" />
        <Text name="taglineEn" label="キャッチコピー（英語）" />
        <Area name="descriptionJa" label="紹介文（日本語）" rows={6} />
        <Area name="descriptionEn" label="紹介文（英語）" rows={6} />
        <Text name="locationJa" label="エリア表示（日本語）" hint="例：山梨県・富士山麓" />
        <Text name="locationEn" label="エリア表示（英語）" />
        <label className="flex items-center gap-2 text-sm text-mist">
          <input type="checkbox" name="isPublished" defaultChecked={property.isPublished} className="accent-amber" /> サイトに公開する
        </label>
        <Text name="sortOrder" label="表示順" type="number" />
      </Section>

      <Section title="施設・設備">
        <Text name="address" label="住所（日本語）" hint="番地まで入力。公開ページには出さず、予約が確定したお客様のページにだけ表示します" />
        <Text name="addressEn" label="住所（英語）" />
        <Text name="latitude" label="地図の緯度" type="number" step="any" hint="公開ページの地図の中心。正確な場所を公開しないよう、おおよその値を入力" />
        <Text name="longitude" label="地図の経度" type="number" step="any" />
        <div className="grid grid-cols-4 gap-3 md:col-span-2">
          <Text name="maxGuests" label="定員" type="number" />
          <Text name="bedrooms" label="寝室" type="number" />
          <Text name="beds" label="ベッド" type="number" />
          <Text name="bathrooms" label="バスルーム" type="number" />
        </div>
        <Text name="checkInTime" label="チェックイン時刻" hint="HH:MM" />
        <Text name="checkOutTime" label="チェックアウト時刻" hint="HH:MM" />
        <div className="md:col-span-2">
          <p className={labelCls}>アメニティ・設備</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {Object.entries(AMENITIES).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-xs text-mist">
                <input type="checkbox" name="amenities" value={key} defaultChecked={property.amenities.includes(key)} className="accent-amber" />
                {label.ja}
              </label>
            ))}
          </div>
        </div>
        <label>
          <span className={labelCls}>特徴タグ（日本語・カンマ区切り）</span>
          <input name="featureTagsJa" defaultValue={property.featureTagsJa.join(", ")} className={inputCls} />
        </label>
        <label>
          <span className={labelCls}>特徴タグ（英語・カンマ区切り）</span>
          <input name="featureTagsEn" defaultValue={property.featureTagsEn.join(", ")} className={inputCls} />
        </label>
      </Section>

      <Section title="料金・税">
        <Text name="directRateMultiplier" label="自社サイト掛け率" type="number" step="0.01" hint="Airbnb価格に対する倍率（例：0.95 = 5%引き）" />
        <Text name="minNightsDefault" label="最低宿泊数（既定）" type="number" />
        <Text name="fallbackWeekdayPrice" label="デフォルト単価・平日（円）" type="number" hint="取り込んだ料金がない日と、3日以上取り込めていない日に使います" />
        <Text name="fallbackWeekendPrice" label="デフォルト単価・週末/祝前日（円）" type="number" />
        <Text name="baseCleaningFee" label="清掃費（円）" type="number" hint="同期で取得できた場合は同期値を優先" />
        <Text name="lodgingTaxPerPersonNight" label="宿泊税等（1人1泊・円）" type="number" hint="課税されない地域は0（サイトの文章からも宿泊税の記載が消えます）" />
        <label>
          <span className={labelCls}>消費税の表示</span>
          <select name="consumptionTaxMode" defaultValue={property.consumptionTaxMode} className={selectCls}>
            <option value="inclusive">内税（価格に含む）</option>
            <option value="exclusive">外税（10%を加算）</option>
          </select>
        </label>
      </Section>

      <fieldset className="border border-line bg-ink-900 p-5">
        <legend className="px-2 text-xs tracking-[0.2em] text-amber">キャンセルポリシー</legend>
        <PolicyEditor initial={normalizePolicy(property.cancellationPolicy)} />
      </fieldset>

      <Section title="ゲスト向け案内">
        <Area name="houseRulesJa" label="ハウスルール（日本語・1行1項目）" rows={6} />
        <Area name="houseRulesEn" label="ハウスルール（英語）" rows={6} />
        <Area name="checkinGuideJa" label="チェックイン案内（日本語）" hint="予約確定後のゲストページに表示" />
        <Area name="checkinGuideEn" label="チェックイン案内（英語）" />
        <Area name="accessJa" label="アクセス（日本語）" />
        <Area name="accessEn" label="アクセス（英語）" />
        <Area name="studioInfoJa" label="撮影利用の案内（日本語）" hint="トップページの「撮影にも、灯りの見学にも。」に表示。空欄の場合は非表示" />
        <Area name="studioInfoEn" label="撮影利用の案内（英語）" />
        <Area name="showroomInfoJa" label="ショールーム体験の案内（日本語）" />
        <Area name="showroomInfoEn" label="ショールーム体験の案内（英語）" />
        <Text name="contactEmail" label="ゲスト向け連絡先メール" type="email" hint="通知メールの返信先・オーナー通知先にも使用" />
      </Section>

      <Section title="事業者・許認可・インボイス">
        <Text name="entityName" label="運営事業者名" />
        <Text name="entityNameEn" label="運営事業者名（英語）" hint="英語のページに表示。空欄の場合は日本語名を表示" />
        <Text name="entityAddress" label="事業者の所在地" hint="特定商取引法に基づく表記・領収書に表示。空欄の場合は「請求があれば開示」と表示" />
        <Text name="entityAddressEn" label="事業者の所在地（英語）" />
        <Text name="entityPhone" label="事業者の電話番号" hint="空欄の場合は「請求があれば開示」と表示" />
        <Text name="entityRepresentative" label="運営責任者" hint="特定商取引法に基づく表記に表示（入力した場合のみ）" />
        <label>
          <span className={labelCls}>事業者区分</span>
          <select name="entityType" defaultValue={property.entityType} className={selectCls}>
            <option value="individual">個人事業主</option>
            <option value="corporation">法人</option>
          </select>
        </label>
        <label>
          <span className={labelCls}>許認可の種別</span>
          <select name="licenseType" defaultValue={property.licenseType} className={selectCls}>
            {Object.entries(LICENSE_LABEL).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <Text name="licenseNumber" label="届出番号・許可番号" hint="サイトの下部・ご利用案内・予約確認ページに表示" />
        <Text name="invoiceRegistrationNumber" label="適格請求書発行事業者登録番号" hint="T＋13桁（未登録の場合は空欄）" />
        <label className="flex items-center gap-2 self-end pb-3 text-sm text-mist">
          <input type="checkbox" name="issueQualifiedInvoice" defaultChecked={property.issueQualifiedInvoice} className="accent-amber" />
          領収書を適格簡易請求書として発行する
        </label>
      </Section>

      <Section title="チャネル同期">
        {property.syncProvider === "beds24" ? (
          <div className="text-sm leading-7 text-mist md:col-span-2">
            {PROVIDER_LABEL.beds24}：{property.beds24Settings ? `${property.beds24Settings.propertyName} / ${property.beds24Settings.roomName}` : "部屋は未設定"}
            <a href="/admin/beds24" className="ml-3 text-xs text-amber hover:underline">
              設定を開く →
            </a>
            <input type="hidden" name="syncProvider" value="beds24" />
            <input type="hidden" name="airbnbIcalUrl" value={property.airbnbIcalUrl ?? ""} />
          </div>
        ) : (
          <>
            <label>
              <span className={labelCls}>同期方式</span>
              <select name="syncProvider" defaultValue={property.syncProvider} className={selectCls}>
                {Object.entries(PROVIDER_LABEL)
                  // 「デモ」の料金と空室は見本のため、本番のサイトでは選べない
                  .filter(([k]) => k !== "beds24" && (k !== "mock" || isDemoMode()))
                  .map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
              </select>
              <span className="mt-1 block text-[0.7rem] leading-5 text-fog">Beds24 への切り替えは、メニューの「Beds24連携」から行います</span>
            </label>
            <Text name="externalPropertyId" label="外部ID" hint="Airbnb リスティングID" />
            <Text name="airbnbIcalUrl" label="Airbnb iCal エクスポートURL（取込元）" className="md:col-span-2" hint="Airbnb 管理画面 > カレンダー > カレンダーをエクスポート のURL" />
          </>
        )}
      </Section>

      <div className="sticky bottom-0 -mx-1 flex items-center gap-4 border-t border-line bg-ink-950/95 px-1 py-4 backdrop-blur">
        <SubmitButton>保存する</SubmitButton>
        <span className="text-xs text-fog">変更はすぐにサイトへ反映されます</span>
      </div>
    </ActionForm>
  );
}
