import { jsonError, sharedRateLimit } from "@/lib/api";
import { getAuth } from "@/lib/auth";

/**
 * 管理画面のログイン（Better Auth）。
 * Better Auth には利用者の登録・変更などの機能もあるが、使うのはログインだけなので、ほかは受け付けない
 * （ログアウトは Server Action で行う）
 */
export async function POST(request: Request): Promise<Response> {
  if (new URL(request.url).pathname !== "/api/auth/sign-in/email") return jsonError("not_found", "not found", 404);
  // 試行は全サーバーの合計で数える。止めるのは接続元だけで、アカウントは止めない（他人がオーナーを締め出せないように）
  const limited = await sharedRateLimit(request, "login", 10, 15 * 60_000);
  if (limited) return limited;
  const auth = await getAuth();
  return auth.handler(request);
}
