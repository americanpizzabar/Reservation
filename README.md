# LUMINA FUJI — 公式予約サイト

山中湖・平野の一棟貸切ヴィラ「LUMINA FUJI」を、自社サイトで直接販売するための予約Webアプリです。
公開サイトは LUMINA FUJI 専用です（データ構造と管理画面は複数物件に対応しているので、将来の追加にも使えます）。
Airbnb の価格・空室と連動し（Phase 1：ミラーリング＋iCal 双方向同期／Phase 2：Beds24 と直接連携）、
Stripe で決済、宿泊者名簿（旅券情報）の取得、ゲスト向け予約確認ページ、オーナー向け管理画面までを備えます。

- **Next.js 16**（App Router / Server Actions / Turbopack）・React 19・Tailwind CSS v4
- **Turso（libSQL）＋ Drizzle ORM**・**Better Auth**（管理者ログイン）
- **Stripe Payment Element**・**Resend**（メール）・**Cloudflare R2**（写真・旅券画像）
- **next-intl**（英語〈既定〉／日本語、ヘッダーの言語メニューで切替）・表示通貨切替（JPY/USD/EUR/AUD/TWD/KRW/CNY・参考レート）
- **Vercel**（東京リージョン hnd1・Cron）

---

## 主な機能

### 公開サイト
| 画面 | 内容 |
| --- | --- |
| トップ `/` | ダイヤモンド富士の全面写真と予約バー、部屋ごとの富士の眺め、有機EL照明、部屋、間取り、空室カレンダー（日別料金・総額）、撮影・照明見学、周辺、よくある質問 |
| ハウス `/house` | 実際の間取り図から選べる全室の写真と説明、設備一覧 |
| ギャラリー `/gallery` | 写真一覧（分類の切替・拡大表示） |
| アクセス `/location` | 車・高速バスでの行き方、おおよその地図、季節の見どころ |
| ご利用案内 `/guide` | チェックイン・チェックアウト、ハウスルール、キャンセル規定、届出番号・運営者、よくある質問 |
| お問い合わせ `/contact` | 宿泊・撮影・照明見学の問い合わせフォーム |
| 予約 `/book/[slug]` | 3ステップ：日程・人数・目的・オプション → 宿泊者名簿（全員分・国外居住者は旅券番号と旅券画像）→ 決済（仮押さえタイマー付き） |
| 予約完了 `/book/[slug]/complete` | 決済と予約の確認（確認待ちのあいだは自動更新）。ほかの予約と重なったときは、請求しないこと（または全額返金）と、別の日程の選び方を案内 |
| 予約確認 `/stays/[code]` | 確認メール・完了画面の専用URL（署名付き）でアクセス。スマートロック暗証番号（チェックイン当日に表示）、チェックイン案内、領収書PDF、カレンダー登録(.ics) |
| 規約 `/legal/*` | 利用規約・プライバシーポリシー・特定商取引法に基づく表記 |

どのページからも「Reserve／予約する」で日程選択のパネルが開き、選んだ日程・人数は予約手続きまで引き継がれます。
以前の `/villas/lumina-fuji` は日程の指定を引き継いでトップへ移動します。

既定の言語は英語（`/`、`/house` など）で、日本語は `/ja/...`。ブラウザの言語設定では自動で切り替えず、ヘッダーの言語メニューで選んだ言語のページに移動します（サイト内の移動では選んだ言語を維持）。`robots.txt` / `sitemap.xml`（hreflang 付き）を自動生成します。
言語を追加する場合は `src/i18n/routing.ts` の `locales`・`LOCALE_LABELS` に追記し、`messages/<言語>.json` と `src/content/` の文章を用意します。

**公開サイトに表示される物件**は、公開中の物件のうち「表示順」がいちばん先の1件です。

### 管理画面 `/admin`
- **ダッシュボード**：本日のチェックイン/アウト、滞在中、今後の予約、売上、稼働率（自社/外部）、同期エラー
- **予約管理**：検索・絞り込み、詳細（料金明細・宿泊者名簿・決済・スマートロック暗証番号）、**キャンセル＆返金**（規定返金額を自動算出・金額調整可）、確認メール再送、領収書PDF
- **カレンダー・料金**：物件ごとの月表示。期間を選んで **料金上書き／オーナーブロック／最低泊数** を設定（同期価格・上書き・既定単価の別を表示）。最低泊数は「管理画面の設定 ＞ Airbnb から同期した値 ＞ 物件の既定値」の順に適用され、管理画面の設定は同期で上書きされません
- **Beds24連携**：招待コードでの接続、部屋と料金の選択、変更通知のURL、取り込みの状況、確認が必要な予約（登録・取消のやり直し）。仕様と設定の手順は [docs/beds24.md](docs/beds24.md)
- **物件**：基本情報、料金設定（掛け率・既定単価・清掃費・宿泊税・消費税）、キャンセル規定エディタ、許認可（民泊/旅館業）・インボイス登録番号、写真・動画（R2 直接アップロード）、オプション、iCal エクスポートURL
- **宿泊者名簿**：期間・物件で抽出、CSV出力（旅券画像は管理者のみ閲覧可能な期限付きURL）
- **会計・CSV**：月次サマリー、標準CSV、**freee 取引インポート形式** CSV
- **同期モニター**：物件ごとの最終同期、手動同期（価格／iCal）、メンテナンス実行、実行・操作ログ
- **お問い合わせ**：撮影・ショールーム等の問い合わせ管理

---

## まずは動かす（デモモード）

環境変数を何も設定しなければ **デモモード** で起動します。LUMINA FUJI の物件情報とサンプルの料金・予約が自動投入され、外部サービスへの送信は一切行いません。

```bash
npm install
npm run dev          # http://localhost:3000
```

| 項目 | 値 |
| --- | --- |
| 管理画面 | http://localhost:3000/admin |
| デモ管理者 | `admin@demo.lumina` / `lumina-demo-2026` |
| 決済 | 「デモ決済」ボタン（実際の請求なし） |
| メール・R2 | 無効（写真はURL指定で登録） |

> **デモモードの制約**：データはローカルでは `.data/demo.db`、Vercel では各インスタンスの `/tmp` に作られる揮発性の SQLite です。
> 再デプロイ・インスタンス切替で初期状態に戻り、インスタンス間でデータは共有されません。検索エンジンには `Disallow: /` を返します。
> 本番運用には必ず Turso を設定してください。

その他のコマンド：

```bash
npm test             # 単体テスト（料金計算・iCal・Beds24・返金・CSV/会計・入力検証・署名）
npm run typecheck    # 型チェック
npm run build        # 本番ビルド（TURSO_DATABASE_URL があればマイグレーションも適用）
npm run fonts:build  # 軽量フォントの作り直し（サイトの文章に新しい漢字を使ったとき）
```

---

## Vercel へのデプロイ

- GitHub 連携済みのプロジェクトでは、プッシュするだけで自動デプロイされます（`vercel.json` でフレームワーク＝Next.js、関数リージョン＝東京 `hnd1`、Cron を指定済み）
- **公開範囲**：プロジェクトの *Settings → Deployment Protection* で「Vercel Authentication」が有効だと、`*.vercel.app` のURLは Vercel にログインしたチームメンバーしか閲覧できません。
  一般公開するには無効にするか、独自ドメイン（*Settings → Domains*）を割り当ててください
- **本番ブランチ**：*Settings → Git* の Production Branch へマージしたコミットが本番URLに反映されます（それ以外のブランチはプレビューURL）
- 環境変数を追加・変更したら再デプロイ（*Deployments → Redeploy*）で反映されます
- 関数の実行時間は Fluid compute の既定値（`vercel.json` の `"fluid": true`）を使います。ルートごとに `maxDuration` を変えると
  Vercel では別々の関数に分割されるため、デモモード（関数インスタンス内の SQLite）では予約データを共有できなくなります。設定は統一してください

## 本番運用のセットアップ

`.env.example` に全項目と説明があります。Vercel の **Project Settings → Environment Variables** に設定し、再デプロイしてください。

### 1. データベース（Turso）
1. Turso でDBを作成（リージョンは東京 `aws-ap-northeast-1` 推奨）
2. `TURSO_DATABASE_URL`（`libsql://...`）と `TURSO_AUTH_TOKEN` を設定
3. マイグレーションはビルド時に自動適用されます（手動：`npm run db:migrate`）
4. 初回だけ `SEED_ON_EMPTY=true` にすると、空のDBに物件のひな形を投入します（投入後は削除）

### 2. 管理者ログイン
- `BETTER_AUTH_SECRET`：32文字以上のランダム文字列（`openssl rand -base64 32`）
- `ADMIN_EMAIL` / `ADMIN_PASSWORD`：起動時に管理者を作成し、パスワードは常にこの値へ同期されます
- 独自ドメインを使う場合は `NEXT_PUBLIC_SITE_URL=https://example.com` を設定（Vercel のURLは自動で許可されます）

### 3. 決済（Stripe）
1. `STRIPE_SECRET_KEY` / `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` を設定
2. Stripe ダッシュボード → Webhook に `https://<ドメイン>/api/webhooks/stripe` を追加し、次のイベントを選択
   - `payment_intent.succeeded` / `payment_intent.payment_failed` / `payment_intent.amount_capturable_updated` / `charge.refunded` / `charge.dispute.created`
   - `payment_intent.amount_capturable_updated` は Beds24 連携で使います（請求の前に、カードの利用枠を押さえたことの通知）
3. 署名シークレットを `STRIPE_WEBHOOK_SECRET` に設定

決済直前に「仮押さえ（`HOLD_MINUTES`、既定10分）」と「外部チャネルのライブ空室確認」を行います。
Beds24 連携では、Beds24 に登録できてからカードに請求するため、満室なら請求しません。
ほかの同期方式では、支払い後に在庫が競合していた場合に自動でキャンセル・全額返金します。

### 4. メール（Resend）
- `RESEND_API_KEY`、`EMAIL_FROM`（Resend で認証済みドメインのアドレス）、`OWNER_NOTIFICATION_EMAIL`（オーナー通知先）
- 送信内容：予約確定（ゲスト・オーナー）、予約不成立のお知らせ（ゲスト）、キャンセル、お問い合わせ受付、同期エラー通知

### 5. 写真・旅券画像（Cloudflare R2）
1. バケットを2つ作成：公開用（物件写真）と非公開用（旅券画像）
2. 公開バケットの公開URL（r2.dev または独自ドメイン）を `R2_PUBLIC_BASE_URL` に設定
3. API トークン（Object Read & Write）を作成し `R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_PUBLIC_BUCKET` / `R2_PRIVATE_BUCKET` を設定
4. ブラウザから直接アップロードするため、**両方のバケットに CORS を設定**します（`AllowedOrigins` は実際のドメインに置き換え）

```json
[
  {
    "AllowedOrigins": ["https://example.com", "https://reservation-xxxx.vercel.app"],
    "AllowedMethods": ["PUT", "GET"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```

### 6. Airbnb との連携（価格・空室）
物件ごとに管理画面「物件 → チャネル同期」で方式を選びます（Beds24 だけは「Beds24連携」の画面で設定します）。

| 方式 | 内容 |
| --- | --- |
| `airbnb_mirror`（Phase 1） | Airbnb の公開価格・空室・最低泊数を取得し、**掛け率**（例 0.95）を掛けて自社価格にします。取得方式は `AIRBNB_PRICE_STRATEGY`（`calendar` / `sampling` / `feed`）。外部の価格フィードを使う `feed` が最も安定します |
| `beds24`（Phase 2） | Beds24 を空室と料金の元にします。予約は Beds24 に登録してから請求・確定し、取消や休止日も反映します。管理画面「Beds24連携」で接続します（[docs/beds24.md](docs/beds24.md)） |
| `manual` | 同期なし（管理画面の料金上書き・既定単価で運用） |

Beds24 とつないだときは、次の iCal は使いません（Airbnb に登録したURLは外してください）。

- **iCal 取込**：Airbnb の「カレンダーをエクスポート」URLを物件の「Airbnb iCal URL」に登録 → Airbnb の予約日を自動ブロック
- **iCal 出力**：管理画面に表示される物件ごとのURLを Airbnb の「カレンダーをインポート」に登録 → 自社予約・オーナーブロックが Airbnb 側でブロック
- 同期に失敗した日は「直近の同期価格」、無い場合は「既定単価（平日／週末・祝前日）」で販売を継続し、オーナーへ通知します

> ⚠️ Airbnb の公式APIは認定パートナー限定です。`airbnb_mirror` は公開Webの内部APIを利用するため、仕様変更で動かなくなる可能性や規約上のリスクがあります。運用前にご判断のうえ、安定運用には Beds24（Phase 2）での連携を推奨します。

### 7. 定期同期（Cron）
- `CRON_SECRET` を設定すると `vercel.json` の Cron（毎日 06:00 JST）が `/api/cron/sync-channels` を実行します
  （期限切れの仮押さえ解放・名簿の保管期限処理・価格/iCal 同期）
- Vercel Hobby プランの Cron は1日1回までです。仕様どおり **iCal 15分ごと・価格 1日4回** で回す場合は、Pro プランにするか外部スケジューラ（cron-job.org、GitHub Actions など）から呼び出してください：

```bash
curl -H "Authorization: Bearer $CRON_SECRET" "https://<ドメイン>/api/cron/sync-channels?stale=1"
```

`?stale=1` は前回同期から一定時間（iCal 15分／価格 6時間／Beds24 10分）経過した物件だけを同期します。
また、カレンダーが表示されたときにも、前回から時間がたっていればバックグラウンドで同期されます。
Beds24 の予約や料金の変更は、変更通知（Webhook）で数秒のうちに反映されます。

---

## 料金計算のルール

```
自社提示総額 = Σ 各泊の販売単価 + 清掃費 + オプション + 宿泊税等（+ 外税の場合は消費税10%）
各泊の販売単価 = 手動上書き（最優先・掛け率なし） > 同期価格 × 掛け率 > 既定単価 × 掛け率
```
- 既定単価は 平日／週末（金・土）・祝前日 の2種類（祝日は `src/lib/holidays.ts` に年次で追記）
- 清掃費は同期で取得できた値を優先
- 宿泊税等は「1人1泊あたり」の金額（課税されない地域は 0。0 のときはサイト・領収書・メールの宿泊税の記載も消えます）
- キャンセル返金：物件ごとの規定（例：30日前まで100%／14日前まで50%／以降0%）で宿泊料・オプションに返金率を適用。清掃費・宿泊税等を全額返金するかも設定可能

## スマートロック暗証番号
予約確定時に予約ごとの暗証番号を自動発行し、ゲストの予約確認ページにはチェックイン当日から表示します。
管理画面の予約詳細で確認できるので、スマートロック側への登録はこの番号で行ってください（ロックとのAPI連携は未実装）。

## 個人情報・宿泊者名簿
- 旅館業法・住宅宿泊事業法に基づき、宿泊者全員の氏名・住所・職業（国外居住者は国籍・旅券番号・旅券画像）を取得します
- 旅券画像は非公開バケットに保存し、管理者のみ期限付きURLで閲覧できます
- チェックアウトから **3年経過** した名簿は自動で匿名化・旅券画像を削除します（メンテナンス処理）
- 名簿CSVの出力・予約キャンセル・設定変更などの操作は監査ログ（同期モニター）に記録されます

## 会計CSV
- **標準CSV**：予約ごとの宿泊費・清掃費・オプション・税・返金・Stripe手数料・純入金額
- **freee 取引インポート形式**：売上高（課税売上10%）、宿泊税（預り金・対象外）、キャンセル料（雑収入・対象外）、Stripe 手数料（支払手数料・非課仕入）
- 税区分は一般的な設定例です。**顧問税理士の指示に合わせて調整してください**

---

## ディレクトリ構成
```
src/
  app/
    [locale]/            公開サイト（ja / en）
    admin/               管理画面（(panel) 配下が要ログイン、_actions は Server Actions）
    api/                 予約・決済・Webhook・iCal・Cron・管理API
  components/            UI（site / home / house / reserve / booking / admin）
  content/               サイト固有の文章と写真の台帳（photos / house / area / faq）
  db/                    Drizzle スキーマ・接続・初期化・シード
  emails/                メールテンプレート（React Email）
  lib/
    pricing.ts           料金計算・予約可否判定（純粋関数）
    booking/             仮押さえ・確定・キャンセル・メンテナンス
    channel-sync/        同期アダプタ（airbnb_mirror / beds24 / manual / mock）
    beds24/              Beds24 との通信・値の変換・接続・照合
    ical.ts / csv.ts / accounting.ts / cancellation.ts / receipt.ts ...
  fonts/                 サイトで使う文字だけを収めた軽量フォント（npm run fonts:build で作成）
  proxy.ts               言語ルーティング（next-intl）
messages/                翻訳（ja.json / en.json）
docs/beds24.md           Beds24 連携の仕様書と設定の手順
drizzle/                 マイグレーション
tests/                   単体テスト（vitest）
public/
  photos/lumina-fuji/    LUMINA FUJI の物件写真
  og.jpg                 SNS共有用画像（1200×630。差し替える場合も同じサイズ推奨）
```

## 表示の速さについて
- **案内ページは作り置き**：トップ・ハウス・ギャラリー・アクセス・ご利用案内・お問い合わせ・規約は、あらかじめ作ったページをそのまま返します。
  管理画面での保存（物件・写真・料金・ブロック・キャンセル）、予約の確定、料金と空室の同期のたびに `src/lib/public-pages.ts` が作り直しを指示し、
  何も変わらなくても1時間ごとに更新します。データベースを直接書き換えた場合は、反映に最大1時間かかります
- **空室と見積もりは毎回最新**：カレンダー・見積もり・予約手続き・予約確認ページは作り置きしません。「今日」の日付も、開いた時点の日本時間に合わせ直します
- **日本語フォントは軽量版**：サイトの文章に出てくる文字だけを収めたフォント（`src/fonts/`）を先に表示し、
  お客様のお名前など、そこにない文字だけを全文字版から補います。文章を変えて文字が足りなくなると `npm test` が知らせるので、`npm run fonts:build` を実行してください

## 写真と文章について
- 文章・写真・間取りは、Airbnb の掲載内容と物件写真（`public/photos/lumina-fuji/`）に基づいています。写真は横位置が幅2400px、縦位置が幅1600px（トップの1枚だけ幅3200px）で、メタデータ（位置情報を含む）削除済みです
- サイトでは `next/image` が閲覧環境に合わせて AVIF / WebP に変換・縮小して配信します。全面表示の写真は空のグラデーションが段にならないよう品質 85 で配信しています
- **トップのいちばん大きな写真**は、管理画面の「物件 → 写真・動画」で差し替えられます（R2 設定時はアップロード、未設定時は `/photos/...` や `https://...` のURLを指定）。初期設定のダイヤモンド富士に限り、玄関サインの線画が重なります
- **部屋・ギャラリーの写真と説明**は `src/content/photos.ts`・`src/content/house.ts`、**周辺の案内**は `src/content/area.ts`、**よくある質問**は `src/content/faq.ts` にまとめています
- **Airbnb の評価**（`src/content/site.ts` の `AIRBNB_RATING`）は 2026年12月7日 に確認した値です。変わったら更新し、表示しない場合は `null` にします
- 本番で Turso を使う場合、初期データは最初の起動時にのみ投入されます。以後の料金・定員・規約などは管理画面から更新してください
