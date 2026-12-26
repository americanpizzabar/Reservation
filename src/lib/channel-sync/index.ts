import "server-only";
import type { Property } from "@/db/schema";
import { AirbnbMirrorAdapter } from "./airbnb-mirror";
import { Beds24Adapter } from "./beds24";
import { ManualAdapter } from "./manual";
import { MockChannelAdapter } from "./mock";
import type { ChannelSyncAdapter } from "./types";

/** sync_provider の設定値で実装クラスを切り替える（Phase 2 は beds24 に変更するだけ） */
export function getChannelAdapter(property: Pick<Property, "syncProvider" | "beds24Settings" | "beds24Status">): ChannelSyncAdapter {
  switch (property.syncProvider) {
    case "airbnb_mirror":
      return new AirbnbMirrorAdapter();
    case "beds24":
      return new Beds24Adapter(property);
    case "mock":
      return new MockChannelAdapter();
    case "manual":
    default:
      return new ManualAdapter();
  }
}

export type { ChannelSyncAdapter } from "./types";
