/** 規約類の本文（運営者情報は物件データから差し込み） */
export type LegalDoc = "terms" | "privacy" | "commerce";
export const LEGAL_DOCS: LegalDoc[] = ["terms", "privacy", "commerce"];
export const LEGAL_UPDATED = "2026-12-27";

export type Operator = { name: string; address: string | null; phone: string | null; representative: string | null; email: string | null };
type Section = { heading: string; body: string[] };
export type LegalContent = { intro?: string; sections: Section[]; table?: [string, string][] };

/** channelManager：予約を Beds24（サイトコントローラー）にも登録しているか（委託先の記載が変わる） */
export function legalContent(doc: LegalDoc, locale: string, op: Operator, opts: { channelManager?: boolean } = {}): LegalContent {
  const ja = locale !== "en";
  const contact = op.email ?? (ja ? "本サイトのお問い合わせフォーム" : "The contact form on this site");

  if (doc === "commerce") {
    return {
      table: ja
        ? [
            ["販売事業者", op.name],
            ...(op.representative ? ([["運営統括責任者", op.representative]] as [string, string][]) : []),
            ["所在地", op.address ?? "請求があった場合には遅滞なく開示いたします"],
            ["電話番号", op.phone ?? "請求があった場合には遅滞なく開示いたします"],
            ["メールアドレス", contact],
            ["販売価格", "予約画面に表示する金額（消費税込）"],
            ["商品代金以外の必要料金", "宿泊税等の公租公課（該当する場合・予約画面に表示）、インターネット接続料金"],
            ["お支払方法", "クレジットカード（Visa / Mastercard / American Express / JCB 等）、Apple Pay、Google Pay"],
            ["お申し込みの期限", "チェックイン日の前日23時59分（日本時間）まで"],
            ["お支払時期", "予約手続き完了時に即時決済されます"],
            ["役務の提供時期", "予約時に指定された宿泊日（チェックイン時刻以降）"],
            ["キャンセル・返金", "ご利用案内に記載のキャンセル規定に基づき、決済に使用した支払方法へ返金いたします"],
          ]
        : [
            ["Seller", op.name],
            ...(op.representative ? ([["Person in charge", op.representative]] as [string, string][]) : []),
            ["Address", op.address ?? "Disclosed without delay upon request"],
            ["Phone", op.phone ?? "Disclosed without delay upon request"],
            ["Email", contact],
            ["Price", "As shown on the booking page (consumption tax included)"],
            ["Additional fees", "Accommodation tax where applicable (shown before payment); internet connection fees"],
            ["Payment methods", "Credit cards (Visa, Mastercard, American Express, JCB, etc.), Apple Pay, Google Pay"],
            ["Booking deadline", "23:59 Japan time on the day before the check-in date"],
            ["Payment timing", "Charged immediately when the reservation is completed"],
            ["Service delivery", "On the reserved dates (from the check-in time)"],
            ["Cancellations & refunds", "Refunded to the original payment method under the cancellation terms in the stay guide"],
          ],
      sections: [],
    };
  }

  if (doc === "privacy") {
    return ja
      ? {
          intro: `${op.name}（以下「当社」）は、本サイトにおけるお客様の個人情報を以下のとおり取り扱います。`,
          sections: [
            { heading: "1. 取得する情報", body: ["氏名、住所、職業、国籍、電話番号、メールアドレス、宿泊者名簿に必要な情報（外国籍で日本国内に住所を有しない方は旅券番号および旅券の写し）、ご予約内容、お問い合わせ内容、アクセスログ・Cookie 等。クレジットカード情報は決済代行会社（Stripe）が直接取得し、当社は保持しません。"] },
            { heading: "2. 利用目的", body: ["ご予約の受付・管理・ご連絡、宿泊者名簿の作成および法令に基づく保存・提出、本人確認、料金の請求・返金、チェックイン情報のご案内、不正利用の防止、サービス改善のため。"] },
            { heading: "3. 保存期間", body: ["宿泊者名簿（旅券の写しを含む）は、住宅宿泊事業法・旅館業法等の定めに従いチェックアウト日から3年間保存し、その後速やかに削除します。その他の情報は利用目的の達成に必要な期間保存します。"] },
            { heading: "4. 第三者提供・委託", body: [`法令に基づく場合を除き、ご本人の同意なく第三者に提供しません。サービス運営のため、決済（Stripe）、メール配信（Resend）、データ保管（Turso、Cloudflare R2）、ホスティング（Vercel）${opts.channelManager ? "、予約と空室の管理（Beds24。氏名・連絡先・ご予約内容に限り、宿泊者名簿の情報は含みません）" : ""}の各事業者に必要な範囲で取扱いを委託します。`] },
            { heading: "5. 安全管理", body: ["旅券画像は非公開ストレージに保存し、権限を持つ管理者のみが有効期限付きのURLで閲覧できます。通信はすべて暗号化されます。"] },
            { heading: "6. 開示・訂正・削除等", body: [`ご本人からの開示・訂正・利用停止・削除のご請求には、法令に従い対応します。お問い合わせ先：${contact}`] },
            { heading: "7. 改定", body: ["本ポリシーは必要に応じて改定し、本ページに掲載した時点で効力を生じます。"] },
          ],
        }
      : {
          intro: `${op.name} ("we") handles personal information on this site as follows.`,
          sections: [
            { heading: "1. Information we collect", body: ["Name, address, occupation, nationality, phone number, email, information required for the statutory guest registry (for foreign nationals without an address in Japan: passport number and a copy of the passport), reservation details, inquiries, access logs and cookies. Card details are collected directly by our payment processor (Stripe); we do not store them."] },
            { heading: "2. Purposes", body: ["Handling and managing reservations, communication, keeping and submitting the guest registry as required by Japanese law, identity verification, billing and refunds, check-in guidance, fraud prevention and service improvement."] },
            { heading: "3. Retention", body: ["The guest registry (including passport copies) is kept for three years after check-out as required by the Private Lodging Business Act / Hotel Business Act, and deleted promptly afterwards. Other information is kept only as long as necessary for the purposes above."] },
            { heading: "4. Sharing and processors", body: [`We do not share personal information with third parties without consent except where required by law. We use processors for payments (Stripe), email (Resend), data storage (Turso, Cloudflare R2)${opts.channelManager ? ", hosting (Vercel) and reservation and availability management (Beds24: name, contact and reservation details only, never the guest registry)" : " and hosting (Vercel)"}, limited to what is necessary.`] },
            { heading: "5. Security", body: ["Passport images are kept in private storage and can only be viewed by authorised administrators through time-limited links. All traffic is encrypted."] },
            { heading: "6. Your rights", body: [`You may request access, correction, suspension of use or deletion of your information in accordance with applicable law. Contact: ${contact}`] },
            { heading: "7. Changes", body: ["We may update this policy; changes take effect when posted on this page."] },
          ],
        };
  }

  return ja
    ? {
        intro: `本規約は、${op.name}（以下「当社」）が本サイトを通じて提供する宿泊施設「LUMINA FUJI」のご宿泊およびスタジオ・ショールーム利用（以下「本サービス」）の利用条件を定めるものです。`,
        sections: [
          { heading: "第1条（予約の成立）", body: ["宿泊契約は、お客様が予約手続きおよび決済を完了し、本サイト上に予約確定画面が表示された時点で成立します。", "予約の受付は、チェックイン日の前日23時59分（日本時間）までとします。"] },
          { heading: "第2条（料金）", body: ["料金は予約画面に表示する金額（消費税込）とし、宿泊税等が課される場合は別途表示します。予約完了時にクレジットカード等で全額をお支払いいただきます。"] },
          { heading: "第3条（宿泊者名簿）", body: ["法令に基づき、宿泊者全員の氏名・住所・職業等をご提出いただきます。日本国内に住所を有しない外国籍の方は、旅券番号および旅券の写しのご提出が必要です。ご提出いただけない場合はご宿泊をお断りすることがあります。"] },
          { heading: "第4条（キャンセル）", body: ["お客様都合によるキャンセルは、本サイトのご利用案内に記載のキャンセル規定に従い返金額を算定し、決済に使用した支払方法へ返金します。"] },
          { heading: "第5条（禁止事項）", body: ["定員を超える宿泊、近隣の迷惑となる騒音・パーティー、屋内での喫煙、事前の合意がない商用撮影・イベント、転貸、法令または公序良俗に反する行為を禁止します。"] },
          { heading: "第6条（スタジオ・ショールーム利用）", body: ["撮影・ショールーム目的でのご利用は、予約時に利用目的をお選びいただき、必要に応じて別途お打ち合わせのうえ実施します。"] },
          { heading: "第7条（損害賠償）", body: ["お客様の故意または過失により施設・備品に損害が生じた場合、その損害を賠償していただきます。"] },
          { heading: "第8条（当社都合による取消）", body: ["天災等の不可抗力、または他の予約チャネルとの在庫競合により宿泊を提供できない場合、当社はお支払い済みの全額を返金し、それ以上の責任を負わないものとします。"] },
          { heading: "第9条（準拠法・管轄）", body: ["本規約は日本法に準拠し、本サービスに関する紛争は当社所在地を管轄する裁判所を第一審の専属的合意管轄裁判所とします。"] },
        ],
      }
    : {
        intro: `These terms govern stays at LUMINA FUJI and its studio and showroom use ("Service"), provided by ${op.name} ("we") through this site.`,
        sections: [
          { heading: "1. Formation of contract", body: ["A reservation is confirmed when you complete the booking and payment and the confirmation screen is displayed.", "Bookings are accepted until 23:59 Japan time on the day before the check-in date."] },
          { heading: "2. Charges", body: ["Prices are as shown on the booking page (consumption tax included); accommodation tax is shown separately where applicable. The full amount is charged at booking."] },
          { heading: "3. Guest registry", body: ["Japanese law requires the name, address and occupation of every guest. Foreign nationals without an address in Japan must provide their passport number and a copy of their passport. We may refuse the stay if this information is not provided."] },
          { heading: "4. Cancellations", body: ["Refunds for cancellations by the guest are calculated under the cancellation terms in the stay guide on this site and returned to the original payment method."] },
          { heading: "5. Prohibited conduct", body: ["Exceeding the maximum occupancy, parties or noise disturbing neighbours, smoking indoors, commercial shoots or events without prior agreement, subletting, and any unlawful conduct are prohibited."] },
          { heading: "6. Studio & showroom use", body: ["For shoots or showroom use, select the purpose when booking; details may be arranged separately."] },
          { heading: "7. Damage", body: ["Guests are liable for damage to the property or furnishings caused intentionally or negligently."] },
          { heading: "8. Cancellation by us", body: ["If we cannot provide the stay due to force majeure or an inventory conflict with another booking channel, we refund the full amount paid and have no further liability."] },
          { heading: "9. Governing law", body: ["These terms are governed by Japanese law. The court with jurisdiction over our location has exclusive jurisdiction in the first instance."] },
        ],
      };
}
