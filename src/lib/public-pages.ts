import "server-only";
import { revalidatePath } from "next/cache";

/**
 * 公開ページ（トップ・ハウス・ギャラリーなど）は作り置きしたものを返しているため、
 * 料金・空室・物件情報・写真を変えたあとに呼び、次に開かれたときに最新の内容で作り直す。
 */
export function refreshPublicPages(): void {
  revalidatePath("/", "layout");
}
