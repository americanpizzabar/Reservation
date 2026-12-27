import "server-only";
import { setTimeout as wait } from "node:timers/promises";
import { revalidatePath } from "next/cache";
import { after } from "next/server";

/**
 * 公開ページ（トップ・ハウス・ギャラリーなど）は作り置きしたものを返しているため、
 * 料金・空室・物件情報・写真を変えたあとに呼び、次に開かれたときに最新の内容で作り直す。
 */
export function refreshPublicPages(): void {
  revalidatePath("/", "layout");
}

/** ページの作り直しにかかる時間の目安（長めに見る） */
const REBUILD_MS = 5_000;

/**
 * 管理画面で保存したとき用。保存したちょうどそのとき、変更前の内容を読んで作り直している途中のページがあると、
 * 作り終えた古いページが最新として残ってしまうため、少し待ってからもう一度作り直しの印を付ける。
 * after() の中からは呼ばない（待っているあいだ、最初の印も反映されなくなるため。そこでは refreshPublicPages を使う）
 */
export function publishChanges(): void {
  refreshPublicPages();
  after(async () => {
    await wait(REBUILD_MS);
    refreshPublicPages();
  });
}
