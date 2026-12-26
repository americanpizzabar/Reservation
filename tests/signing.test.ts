import { describe, expect, it, vi } from "vitest";
import { issueToken, openSecret, readToken, sealSecret, sign, signingSecret, verifySignature } from "@/lib/signing";

describe("signing", () => {
  it("verifies its own signatures and rejects tampering", () => {
    const sig = sign("booking:b1");
    expect(verifySignature("booking:b1", sig)).toBe(true);
    expect(verifySignature("booking:b2", sig)).toBe(false);
    expect(verifySignature("booking:b1", null)).toBe(false);
  });
  it("issues expiring tokens", () => {
    const { token } = issueToken("b1|checkout", 60);
    expect(readToken(token)).toBe("b1|checkout");
    const [body, sig] = token.split(".");
    const forged = Buffer.from(Buffer.from(body, "base64url").toString().replace("b1", "b9")).toString("base64url");
    expect(readToken(`${forged}.${sig}`)).toBeNull();
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 61_000);
    expect(readToken(token)).toBeNull();
    vi.useRealTimers();
  });
  it("seals secrets for storage", () => {
    const sealed = sealSecret("refresh-token", "beds24");
    expect(sealed).not.toContain("refresh-token");
    expect(sealSecret("refresh-token", "beds24")).not.toBe(sealed);
    expect(openSecret(sealed, "beds24")).toBe("refresh-token");
    // 用途が違う・改ざんされた・空の値は開けない
    expect(openSecret(sealed, "other")).toBeNull();
    const parts = sealed.split(".");
    parts[3] = `${parts[3][0] === "A" ? "B" : "A"}${parts[3].slice(1)}`;
    expect(openSecret(parts.join("."), "beds24")).toBeNull();
    expect(openSecret(null, "beds24")).toBeNull();
    expect(openSecret("v1.a.b", "beds24")).toBeNull();
  });
  it("falls back to a key that every server shares when BETTER_AUTH_SECRET is missing", () => {
    const store = globalThis as { __luminaSigningKey?: string };
    // 別のサーバー（プロセス）で動いた場合と同じ状態にして鍵を作る
    const onNewServer = () => {
      delete store.__luminaSigningKey;
      return signingSecret();
    };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubEnv("BETTER_AUTH_SECRET", "");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("TURSO_DATABASE_URL", "libsql://example.turso.io");
    vi.stubEnv("TURSO_AUTH_TOKEN", "token-a");
    const key = onNewServer();
    expect(key).toHaveLength(64);
    expect(key).not.toContain("token-a");
    expect(onNewServer()).toBe(key);
    vi.stubEnv("TURSO_AUTH_TOKEN", "token-b");
    expect(onNewServer()).not.toBe(key);
    vi.stubEnv("BETTER_AUTH_SECRET", "chosen-by-the-owner");
    expect(signingSecret()).toBe("chosen-by-the-owner");
    vi.unstubAllEnvs();
    warn.mockRestore();
    delete store.__luminaSigningKey;
  });
});
