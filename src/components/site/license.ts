import type { LicenseType } from "@/db/schema";

export const LICENSE_LABEL_KEYS: Record<LicenseType, "licenseMinpaku" | "licenseRyokan" | "licenseTokku"> = {
  minpaku: "licenseMinpaku",
  ryokan: "licenseRyokan",
  tokku: "licenseTokku",
};
