import "server-only";
import { env, isDemoMode, isStripeEnabled } from "@/lib/env";

/**
 * 安全のために、オーナーに設定をすすめるもの。
 * 値そのものは画面に出さず、未設定か短すぎるかだけを調べる。
 */
export function securityAdvice(): { name: string; reason: string }[] {
  if (isDemoMode()) return [];
  const advice: { name: string; reason: string }[] = [];
  if ((env.betterAuthSecret?.length ?? 0) < 32) {
    advice.push({
      name: "BETTER_AUTH_SECRET",
      reason: `ログインと、Beds24 の接続情報を守る鍵です。${env.betterAuthSecret ? "いまの値は短いので、" : ""}32文字以上のランダムな文字にしてください。あとから変えると Beds24 をつなぎ直すことになるため、つなぐ前の設定をおすすめします`,
    });
  }
  if ((env.adminPassword?.length ?? 0) < 12) {
    advice.push({ name: "ADMIN_PASSWORD", reason: "管理画面のパスワードが短めです。12文字以上の、ほかのサービスで使っていないものに変えてください" });
  }
  if (!env.cronSecret) {
    advice.push({ name: "CRON_SECRET", reason: "毎朝の定期処理が、正しい相手から呼ばれたことを確かめる合言葉です。未設定のあいだは、毎朝の処理を一部に絞っています" });
  }
  if (isStripeEnabled() && !env.stripeWebhookSecret) {
    advice.push({ name: "STRIPE_WEBHOOK_SECRET", reason: "Stripe からの入金の知らせを受け取るための鍵です。未設定だと、お客様が支払いの直後に画面を閉じたとき、予約の確定が遅れます" });
  }
  return advice;
}
