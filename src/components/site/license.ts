import type { LicenseType } from "@/db/schema";

/** messages の license.* のキー */
export const LICENSE_LABEL_KEYS: Record<LicenseType, "minpaku" | "ryokan" | "tokku"> = {
  minpaku: "minpaku",
  ryokan: "ryokan",
  tokku: "tokku",
};
