import "server-only";

/**
 * 環境変数の集約。未設定のサービスはデモモード（安全な代替動作）で動きます。
 * 本番運用時は .env.example を参照して Vercel の Environment Variables に設定してください。
 */
function read(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() !== "" ? v.trim() : undefined;
}

/** 整数の環境変数。数字でない値は既定値にし、範囲の外の値は端に寄せる */
function readInt(name: string, fallback: number, min: number, max: number): number {
  const value = Number(read(name) ?? fallback);
  return Math.min(max, Math.max(min, Number.isFinite(value) ? Math.round(value) : fallback));
}

/** はい／いいえの環境変数。読み取れない値は、未設定と同じ扱いにする */
function readFlag(name: string): boolean | undefined {
  const value = read(name)?.toLowerCase() ?? "";
  if (["true", "1", "yes", "on"].includes(value)) return true;
  if (["false", "0", "no", "off"].includes(value)) return false;
  return undefined;
}

export const env = {
  /** Vercel のプレビューでは、試し操作で本番のデータを変えないよう、接続情報があっても使わない（デモとして動く） */
  get tursoUrl() {
    return process.env.VERCEL_ENV === "preview" ? undefined : read("TURSO_DATABASE_URL");
  },
  get tursoToken() {
    return read("TURSO_AUTH_TOKEN");
  },
  get betterAuthSecret() {
    return read("BETTER_AUTH_SECRET");
  },
  get adminEmail() {
    return read("ADMIN_EMAIL");
  },
  get adminPassword() {
    return read("ADMIN_PASSWORD");
  },
  get adminName() {
    return read("ADMIN_NAME") ?? "Owner";
  },
  get stripeSecretKey() {
    return read("STRIPE_SECRET_KEY");
  },
  get stripePublishableKey() {
    return read("NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY");
  },
  get stripeWebhookSecret() {
    return read("STRIPE_WEBHOOK_SECRET");
  },
  get resendApiKey() {
    return read("RESEND_API_KEY");
  },
  get emailFrom() {
    return read("EMAIL_FROM") ?? "LUMINA FUJI <onboarding@resend.dev>";
  },
  get ownerEmail() {
    return read("OWNER_NOTIFICATION_EMAIL");
  },
  get r2AccountId() {
    return read("R2_ACCOUNT_ID");
  },
  get r2AccessKeyId() {
    return read("R2_ACCESS_KEY_ID");
  },
  get r2SecretAccessKey() {
    return read("R2_SECRET_ACCESS_KEY");
  },
  get r2PublicBucket() {
    return read("R2_PUBLIC_BUCKET");
  },
  get r2PrivateBucket() {
    return read("R2_PRIVATE_BUCKET");
  },
  get r2PublicBaseUrl() {
    return read("R2_PUBLIC_BASE_URL")?.replace(/\/$/, "");
  },
  get cronSecret() {
    return read("CRON_SECRET");
  },
  get holdMinutes() {
    return readInt("HOLD_MINUTES", 10, 5, 60);
  },
  get syncDaysAhead() {
    return readInt("SYNC_DAYS_AHEAD", 365, 30, 540);
  },
  /** 決済前に空室を確認できないとき予約を止めるか（未設定なら同期方式ごとの既定に従う：Beds24 は止める） */
  get strictLiveVerify(): boolean | undefined {
    return readFlag("STRICT_LIVE_VERIFY");
  },
  get allowDemoPayments() {
    return read("ALLOW_DEMO_PAYMENTS") === "true";
  },
  get airbnb() {
    return {
      apiKey: read("AIRBNB_API_KEY") ?? "d306zoyjsyarp7ifhu67rjxn52tv0t20",
      calendarHash:
        read("AIRBNB_CALENDAR_QUERY_HASH") ?? "8f08e03c7bd16fcad3c92a3592c19a8b559a0d0855a84028d1163d4733ed9ade",
      pdpHash: read("AIRBNB_PDP_QUERY_HASH"),
      priceStrategy: (read("AIRBNB_PRICE_STRATEGY") ?? "calendar") as "calendar" | "feed" | "sampling",
      priceFeedUrl: read("AIRBNB_PRICE_FEED_URL"),
      priceFeedToken: read("AIRBNB_PRICE_FEED_TOKEN"),
      sampleDays: readInt("AIRBNB_PRICE_SAMPLE_DAYS", 60, 0, 365),
      locale: read("AIRBNB_LOCALE") ?? "ja",
    };
  },
  get beds24() {
    return {
      refreshToken: read("BEDS24_REFRESH_TOKEN"),
      apiBase: (read("BEDS24_API_BASE") ?? "https://beds24.com/api/v2").replace(/\/$/, ""),
    };
  },
};

/** Turso 未設定時とプレビューはデモモード（/tmp の SQLite にサンプルデータを自動投入） */
export function isDemoMode(): boolean {
  return !env.tursoUrl;
}

/** Stripe のテスト用の鍵か（実際の請求は発生しない） */
export function isStripeTestMode(): boolean {
  return /^(sk|rk)_test_/.test(env.stripeSecretKey ?? "");
}

/**
 * デモモード（Turso未設定）は外部への副作用を持たないサンドボックスとして動作させる。
 * Stripe はテスト用の鍵の場合のみデモモードでも有効。
 */
export function isStripeEnabled(): boolean {
  if (!env.stripeSecretKey || !env.stripePublishableKey) return false;
  return !isDemoMode() || isStripeTestMode();
}

/** Stripe 未設定でデモ決済を許可するか（本番DB接続時は明示的に許可した場合のみ） */
export function isDemoPaymentAllowed(): boolean {
  if (isStripeEnabled()) return false;
  return isDemoMode() || env.allowDemoPayments;
}

export function isR2Enabled(): boolean {
  if (isDemoMode()) return false;
  return Boolean(env.r2AccountId && env.r2AccessKeyId && env.r2SecretAccessKey && env.r2PrivateBucket);
}

export function isEmailEnabled(): boolean {
  return Boolean(env.resendApiKey) && !isDemoMode();
}

/** 絶対URL（メール・iCal URL表示用） */
export function getSiteUrl(): string {
  const explicit = read("NEXT_PUBLIC_SITE_URL");
  if (explicit) return explicit.replace(/\/$/, "");
  if (process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.VERCEL_BRANCH_URL) return `https://${process.env.VERCEL_BRANCH_URL}`;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return `http://localhost:${process.env.PORT ?? 3000}`;
}

/** デモモードの管理者アカウント（データは揮発・外部送信なしのサンドボックス専用） */
export const DEMO_ADMIN = {
  email: "admin@demo.lumina",
  password: "lumina-demo-2026",
};

/** 起動時に作成する管理者。本番は ADMIN_EMAIL / ADMIN_PASSWORD 必須 */
export function bootstrapAdminCredentials(): { email: string; password: string; name: string; isDemo: boolean } | null {
  if (env.adminEmail && env.adminPassword) {
    return { email: env.adminEmail.toLowerCase(), password: env.adminPassword, name: env.adminName, isDemo: false };
  }
  if (isDemoMode()) return { ...DEMO_ADMIN, name: "Demo Owner", isDemo: true };
  return null;
}
