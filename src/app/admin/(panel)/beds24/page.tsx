import { Check } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  connectBeds24Action,
  disconnectBeds24Action,
  moveSiteBlocksAction,
  syncBeds24Action,
  testBeds24Action,
} from "@/app/admin/_actions/beds24";
import { Beds24RoomForm } from "@/components/admin/beds24-room-form";
import { ChannelBookingActions } from "@/components/admin/channel-booking-actions";
import { CopyButton } from "@/components/admin/copy-button";
import { ActionForm, SubmitButton } from "@/components/admin/forms";
import { BookingStatusBadge, btnDanger, btnOutline, btnPrimary, inputCls, labelCls, PageHeader, Panel, Stat } from "@/components/admin/ui";
import { BEDS24_SCOPE_LABEL, channelPushLabel } from "@/lib/admin/labels";
import { channelAttention, listAllProperties } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { fetchRooms, getConnection, refreshTokenOf } from "@/lib/beds24/client";
import { beds24WebhookUrl, connectionPrerequisite } from "@/lib/beds24/connection";
import { missingScopes, REQUIRED_SCOPES } from "@/lib/beds24/mapping";
import { siteOnlyBlocks } from "@/lib/beds24/sync";
import type { Beds24Room } from "@/lib/beds24/types";
import { formatDate, formatDateTime } from "@/lib/dates";
import { getSiteProperty } from "@/lib/properties";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Beds24連携" };

const BEDS24_API_PAGE = "https://beds24.com/control3.php?pagetype=apiv2";

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: React.ReactNode }) {
  return (
    <li className="grid grid-cols-[2rem_1fr] gap-x-4 border-t border-line py-6 first:border-t-0 first:pt-0 last:pb-0">
      <span
        className={cn(
          "flex h-7 w-7 items-center justify-center border text-xs tabular-nums",
          done ? "border-success/50 text-success" : "border-line-strong text-mist",
        )}
      >
        {done ? <Check className="h-3.5 w-3.5" aria-label="完了" /> : n}
      </span>
      <div className="min-w-0">
        <h3 className="pt-0.5 text-sm text-paper">{title}</h3>
        <div className="mt-3 space-y-3 text-xs leading-6 text-mist">{children}</div>
      </div>
    </li>
  );
}

function ConnectForm({ label }: { label: string }) {
  return (
    <ActionForm action={connectBeds24Action} className="max-w-xl" resetOnSuccess>
      <label className="block">
        <span className={labelCls}>招待コード（Invite code）</span>
        <input name="code" type="password" required autoComplete="off" spellCheck={false} placeholder="Beds24 で作ったコードを貼り付け" className={inputCls} />
      </label>
      <SubmitButton className={cn(btnPrimary, "mt-3")} pendingLabel="接続中…">
        {label}
      </SubmitButton>
    </ActionForm>
  );
}

function InviteCodeGuide() {
  return (
    <>
      <p>
        <a href={BEDS24_API_PAGE} target="_blank" rel="noreferrer" className="text-amber hover:underline">
          Beds24 の設定画面（SETTINGS &gt; MARKETPLACE &gt; API）
        </a>
        で「Generate invite code」を押し、次の許可だけを選んで作ります。コードは1回だけ使えます。期限があるので、作ったらすぐに下の欄へ貼り付けてください。
      </p>
      <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
        {REQUIRED_SCOPES.map((scope) => (
          <li key={scope} className="flex items-baseline gap-2">
            <code className="shrink-0 text-[0.7rem] text-paper">{scope}</code>
            <span className="text-fog">{BEDS24_SCOPE_LABEL[scope]}</span>
          </li>
        ))}
      </ul>
      <p className="text-fog">
        IPアドレスの制限（whitelist）は空欄のままにしてください。物件が別のアカウントにあるときは「Allow linked properties」も選びます。
      </p>
    </>
  );
}

export default async function Beds24Page({ searchParams }: PageProps<"/admin/beds24">) {
  await requireAdmin();
  const sp = await searchParams;
  const prerequisite = connectionPrerequisite();
  const [connection, all, siteProperty, attention] = await Promise.all([getConnection(), listAllProperties(), getSiteProperty(), channelAttention()]);
  const linked = all.find((p) => p.syncProvider === "beds24") ?? null;
  const property = linked ?? all.find((p) => p.id === siteProperty?.id) ?? all[0] ?? null;
  const { token, source, unreadable } = refreshTokenOf(connection);
  const connected = !prerequisite && Boolean(token);
  const lacking = connected && connection?.account ? missingScopes(connection.account.scopes) : [];
  const settings = linked?.beds24Settings ?? null;
  const status = linked?.beds24Status ?? null;

  // 部屋を選ぶとき（まだ選んでいない、または選び直すとき）だけ、部屋の一覧を読み込む
  let rooms: Beds24Room[] = status?.room ? [status.room] : [];
  let roomsError: string | null = null;
  if (connected && (rooms.length === 0 || sp.rooms === "all")) {
    try {
      rooms = await fetchRooms();
      if (rooms.length === 0) roomsError = "Beds24 に部屋が登録されていないか、この招待コードでは見られません。";
    } catch (error) {
      roomsError = (error as Error).message;
    }
  }
  const siteBlocks = linked && connected ? await siteOnlyBlocks(linked.id) : [];
  const running = Boolean(linked && connected && status);

  return (
    <>
      <PageHeader
        title="Beds24連携"
        description="Beds24 を空室と料金の元にして、Airbnb などの予約サイトとこのサイトをつなぎます。サイトの予約は、Beds24 に登録できてからカードに請求して確定するため、他の予約と重なりません。"
        actions={
          running ? (
            <ActionForm action={syncBeds24Action}>
              <SubmitButton className={btnPrimary} pendingLabel="取り込み中…">
                今すぐ取り込む
              </SubmitButton>
            </ActionForm>
          ) : null
        }
      />

      {connection?.lastError || unreadable ? (
        <p role="alert" className="mb-6 border border-danger/50 bg-danger/5 px-4 py-3 text-sm leading-6 text-danger">
          {connection?.lastError ?? "保存した接続情報を読み取れません（環境変数 BETTER_AUTH_SECRET が変わった可能性があります）。招待コードを作り直して、接続し直してください。"}
        </p>
      ) : null}

      {linked && status ? (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="最後の取り込み" value={linked.lastRatesSyncAt ? formatDateTime(linked.lastRatesSyncAt, "ja") : "—"} hint={`${status.days}日分`} />
          <Stat label="予約できる日" value={`${status.days - status.closed}日`} hint={`予約できない日 ${status.closed}日（うち休止 ${status.blackout}日）`} />
          <Stat
            label="変更通知の受信"
            value={connection?.lastWebhookAt ? formatDateTime(connection.lastWebhookAt, "ja") : "まだありません"}
            tone={connection?.lastWebhookAt ? undefined : "amber"}
          />
          <Stat label="確認が必要な予約" value={`${attention.length}件`} tone={attention.length ? "amber" : undefined} />
        </div>
      ) : null}

      {attention.length ? (
        <Panel title="確認が必要な予約" className="mb-6">
          <ul className="space-y-5">
            {attention.map((b) => (
              <li key={b.id} className="border-t border-line pt-5 first:border-t-0 first:pt-0">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  <Link href={`/admin/bookings/${b.id}`} className="tabular-nums text-paper hover:text-amber">
                    {b.bookingCode}
                  </Link>
                  <span className="text-mist">
                    {formatDate(b.checkIn, "ja")} 〜 {formatDate(b.checkOut, "ja")}
                  </span>
                  <span className="text-mist">{b.guestName}</span>
                  <BookingStatusBadge status={b.status} />
                  <span className="text-xs text-fog">Beds24：{channelPushLabel(b)}</span>
                </div>
                <p className="mt-1.5 text-xs leading-6 text-mist">
                  {b.channelIssue ??
                    (b.status === "confirmed"
                      ? "Beds24 に登録されていません。登録すると、Airbnb などでもこの日程が閉じます。"
                      : "Beds24 側の取消が終わっていません。次の取り込みのときに自動でやり直します。")}
                </p>
                <ChannelBookingActions booking={b} linked={linked?.id === b.propertyId} className="mt-3" />
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <Panel title={running ? "接続と設定" : "接続の手順"}>
          <ol>
            <Step n={1} title="データベースと暗号化の鍵を用意する" done={!prerequisite}>
              {prerequisite ? (
                <>
                  <p className="text-amber">{prerequisite}。</p>
                  <p>
                    Vercel の Settings &gt; Environment Variables に TURSO_DATABASE_URL・TURSO_AUTH_TOKEN・BETTER_AUTH_SECRET を設定し、デプロイし直すと、次の手順に進めます（手順は
                    README にあります）。
                  </p>
                </>
              ) : (
                <p>設定済みです。接続情報は暗号化して保存します。</p>
              )}
            </Step>

            <Step n={2} title="Beds24 の招待コードで接続する" done={connected && !connection?.lastError && lacking.length === 0}>
              {connected ? (
                <>
                  <p>
                    {source === "env" ? "環境変数 BEDS24_REFRESH_TOKEN で接続しています。" : `接続済みです（${connection?.connectedAt ? formatDateTime(connection.connectedAt, "ja") : "—"}）。`}
                    {connection?.account?.ownerId ? ` アカウント番号 ${connection.account.ownerId}` : ""}
                  </p>
                  {lacking.length ? <p className="text-danger">許可が足りません：{lacking.join("、")}。招待コードを作り直して、接続し直してください。</p> : null}
                  <ActionForm action={testBeds24Action}>
                    <SubmitButton className={btnOutline} pendingLabel="確認中…">
                      接続を確認する
                    </SubmitButton>
                  </ActionForm>
                  <details>
                    <summary className="cursor-pointer text-mist hover:text-amber">接続し直す</summary>
                    <div className="mt-3 space-y-3">
                      <InviteCodeGuide />
                      <ConnectForm label="接続し直す" />
                    </div>
                  </details>
                </>
              ) : (
                <>
                  <InviteCodeGuide />
                  {prerequisite ? <p className="text-fog">手順1が終わると、ここにコードの入力欄が出ます。</p> : <ConnectForm label="接続する" />}
                </>
              )}
            </Step>

            <Step n={3} title="使う部屋と料金を選ぶ" done={Boolean(settings && status)}>
              {!connected || !property ? (
                <p>接続すると、Beds24 の部屋の一覧から LUMINA FUJI にあたる部屋を選べます。料金を Beds24 とサイトのどちらで決めるかも、ここで選びます。</p>
              ) : (
                <>
                  {roomsError ? <p className="text-danger">{roomsError}</p> : null}
                  {settings && !status ? <p className="text-amber">まだ取り込めていません。下のボタンでもう一度取り込んでください。</p> : null}
                  {rooms.length ? (
                    <Beds24RoomForm
                      propertyId={property.id}
                      rooms={rooms}
                      current={
                        settings && linked?.externalPropertyId && rooms.some((r) => String(r.roomId) === linked.externalPropertyId)
                          ? { roomId: linked.externalPropertyId, priceColumn: settings.priceColumn, applyMinStay: settings.applyMinStay, useCleaningFee: settings.useCleaningFee }
                          : null
                      }
                      siteCleaningFee={property.baseCleaningFee}
                      multiplier={property.directRateMultiplier}
                    />
                  ) : null}
                  {settings && sp.rooms !== "all" ? (
                    <p>
                      <Link href="/admin/beds24?rooms=all" className="text-mist hover:text-amber">
                        部屋の一覧を読み込み直す →
                      </Link>
                    </p>
                  ) : null}
                </>
              )}
            </Step>

            <Step n={4} title="変更通知のURLを Beds24 に登録する" done={Boolean(connection?.lastWebhookAt)}>
              <p>
                Beds24 の SETTINGS &gt; MARKETPLACE &gt; WEBHOOKS（Inventory Webhooks）に、次のURLを登録します。Airbnb などに予約が入ると、数秒でサイトのカレンダーに反映されます。
              </p>
              {connected ? (
                <>
                  <div className="break-all border border-line bg-ink-850 p-3 font-mono text-[0.7rem] text-paper">{beds24WebhookUrl()}</div>
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                    <CopyButton value={beds24WebhookUrl()} label="URLをコピー" />
                    <span className={connection?.lastWebhookAt ? "text-success" : "text-fog"}>
                      {connection?.lastWebhookAt ? `最後の受信 ${formatDateTime(connection.lastWebhookAt, "ja")}` : "まだ届いていません（Beds24 で料金か空室を1日変えると届きます）"}
                    </span>
                  </div>
                  <p className="text-fog">このURLは鍵を含みます。Beds24 以外には貼らないでください。</p>
                </>
              ) : (
                <p className="text-fog">接続すると、ここに専用のURLが表示されます。</p>
              )}
              <p className="text-fog">通知がなくても、カレンダーが開かれたとき（前回から10分以上）と、毎日1回は取り込みます。最低泊数だけの変更は通知されないため、この間隔で反映します。</p>
            </Step>

            <Step n={5} title="Stripe の通知を1つ増やす" done={false}>
              <p>
                Stripe の Webhook に、イベント <code className="text-[0.7rem] text-paper">payment_intent.amount_capturable_updated</code>{" "}
                を追加します。お客様が支払いの途中で画面を閉じても、予約の登録と請求が最後まで進むようにするためです。
              </p>
            </Step>

            <Step n={6} title="Airbnb を Beds24 につなぎ、iCal の連携を外す" done={false}>
              <p>
                Beds24 の SETTINGS &gt; CHANNEL MANAGER &gt; AIRBNB で Airbnb のアカウントをつなぎ、LUMINA FUJI の部屋に割り当てます。空室・料金・予約は、Beds24 と Airbnb のあいだで双方向に同期されます。
              </p>
              <p>つないだあとは、Airbnb とこのサイトを直接つないでいた iCal のURLを、Airbnb 側から外してください（二重に閉じるのを防ぐため）。</p>
              <p>Beds24 の自動メール（GUEST MANAGEMENT &gt; AUTO ACTIONS）を使っている場合は、サイトの予約にも送られることがあります。確認メールが二重にならないよう、対象から外してください。</p>
            </Step>
          </ol>
        </Panel>

        <div className="space-y-6">
          {linked && status && settings ? (
            <Panel title="最後に取り込んだ内容">
              <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-sm">
                {(
                  [
                    ["部屋", `${settings.propertyName} / ${settings.roomName}`],
                    ["料金", settings.priceColumn ? `Beds24 の料金${settings.priceColumn} × ${linked.directRateMultiplier}` : "サイトの料金設定"],
                    ["料金が入っている日", settings.priceColumn ? `${status.priced}日` : "—"],
                    ["休止にしている日", `${status.blackout}日`],
                    ["最低2泊以上の日", `${status.minStayDays}日`],
                    ["チェックイン不可の日", `${status.noCheckIn}日`],
                    ["チェックアウト不可の日", `${status.noCheckOut}日`],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-xs leading-6 text-fog">{label}</dt>
                    <dd className="text-right tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
              {status.minStayDays > 0 ? (
                <p className="mt-4 text-xs leading-6 text-mist">
                  {settings.applyMinStay
                    ? "Beds24 の最低泊数を、サイトにも適用しています。"
                    : `Beds24 で最低2泊以上の日が ${status.minStayDays}日ありますが、サイトでは1泊から受け付けています。`}
                </p>
              ) : null}
              {settings.priceColumn > 0 && status.priced < status.days ? (
                <p className="mt-2 text-xs leading-6 text-mist">料金が入っていない {status.days - status.priced}日は、サイトで受け付けていません。Beds24 に料金を入れると予約できるようになります。</p>
              ) : null}
              <p className="mt-4">
                <Link href="/admin/sync" className="text-xs text-mist hover:text-amber">
                  実行の記録を見る（同期モニター）→
                </Link>
              </p>
            </Panel>
          ) : null}

          {siteBlocks.length ? (
            <Panel title="サイトだけで閉じている日">
              <p className="text-xs leading-6 text-mist">
                {siteBlocks.length}日がサイトだけで閉じています（連携を始める前のオーナーブロックなど）。Beds24 の休止日に移すと、Airbnb などでも閉じます。
              </p>
              <ActionForm action={moveSiteBlocksAction} className="mt-4">
                <SubmitButton className={btnOutline} pendingLabel="移動中…">
                  Beds24 の休止日に移す
                </SubmitButton>
              </ActionForm>
            </Panel>
          ) : null}

          <Panel title="この連携で行うこと">
            <ul className="list-disc space-y-1.5 pl-4 text-xs leading-6 text-mist">
              <li>Beds24 → サイト：空室・1泊の料金・休止日・泊数の条件</li>
              <li>サイト → Beds24：予約（氏名・連絡先・人数・金額）と取消、休止日</li>
              <li>宿泊者名簿（旅券・住所・職業）は Beds24 に送りません</li>
              <li>予約の前に空室を確かめ、Beds24 に登録できてからカードに請求します。満室なら請求しません</li>
              <li>カレンダーの上書き料金はサイトだけの値段です（Beds24 には送りません）</li>
            </ul>
          </Panel>

          {connected && source === "db" ? (
            <Panel title="連携の解除">
              <p className="text-xs leading-6 text-mist">
                Beds24 で閉じている日は「オーナーブロック」として閉じたまま残し、予約の登録と取り込みを止めます。Beds24 に登録済みの予約は、Beds24 に残ります。
              </p>
              <ActionForm action={disconnectBeds24Action} className="mt-4">
                <SubmitButton className={btnDanger} pendingLabel="解除中…" confirm="Beds24 との連携を解除します。以後、Airbnb などの予約がサイトに反映されなくなります。よろしいですか？">
                  連携を解除する
                </SubmitButton>
              </ActionForm>
            </Panel>
          ) : null}
        </div>
      </div>
    </>
  );
}
