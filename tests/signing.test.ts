import { describe, expect, it, vi } from "vitest";
import { issueToken, readToken, sign, verifySignature } from "@/lib/signing";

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
});
