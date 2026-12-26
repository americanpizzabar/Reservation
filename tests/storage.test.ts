import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { presignPrivateDownload, presignUpload } from "@/lib/storage";

const R2 = {
  TURSO_DATABASE_URL: "libsql://test.invalid",
  R2_ACCOUNT_ID: "account",
  R2_ACCESS_KEY_ID: "key-id",
  R2_SECRET_ACCESS_KEY: "secret-key",
  R2_PRIVATE_BUCKET: "private-bucket",
};

describe("R2 の署名付きURL（計算だけで、通信はしない）", () => {
  beforeAll(() => {
    Object.assign(process.env, R2);
  });
  afterAll(() => {
    for (const name of Object.keys(R2)) delete process.env[name];
  });

  it("アップロード用：ブラウザから送る写真が断られないよう、検査値を含めない。種類の異なるファイルは送れない", async () => {
    const url = new URL(await presignUpload("private", "passports/pending/a.jpg", "image/jpeg", 600));
    expect([...url.searchParams.keys()].filter((k) => /checksum/i.test(k))).toEqual([]);
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toContain("content-type");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("600");
    expect(url.href).not.toContain("secret-key");
  });

  it("旅券画像の閲覧用：5分で切れる", async () => {
    const url = new URL(await presignPrivateDownload("passports/2026/a.jpg"));
    expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
  });
});
