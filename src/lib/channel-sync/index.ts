import "server-only";
import type { SyncProvider } from "@/db/schema";
import { AirbnbMirrorAdapter } from "./airbnb-mirror";
import { Beds24Adapter } from "./beds24";
import { ManualAdapter } from "./manual";
import { MockChannelAdapter } from "./mock";
import type { ChannelSyncAdapter } from "./types";

/** sync_provider の設定値で実装クラスを切り替える（Phase 2 は beds24 に変更するだけ） */
export function getChannelAdapter(provider: SyncProvider): ChannelSyncAdapter {
  switch (provider) {
    case "airbnb_mirror":
      return new AirbnbMirrorAdapter();
    case "beds24":
      return new Beds24Adapter();
    case "mock":
      return new MockChannelAdapter();
    case "manual":
    default:
      return new ManualAdapter();
  }
}

export const PROVIDER_LABELS: Record<SyncProvider, string> = {
  airbnb_mirror: "Airbnb ミラーリング（Phase 1）",
  beds24: "Beds24 サイトコントローラー（Phase 2）",
  manual: "手動運用（同期なし）",
  mock: "デモ（疑似Airbnbデータ）",
};

export type { ChannelSyncAdapter } from "./types";
