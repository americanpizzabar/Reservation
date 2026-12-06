import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

/** 多言語ルーティング（/ = 日本語、/en = 英語）。API・管理画面・静的ファイルは対象外 */
export default createMiddleware(routing);

export const config = {
  matcher: ["/((?!api|admin|_next|_vercel|.*\\..*).*)"],
};
