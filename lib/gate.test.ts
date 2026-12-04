import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GATE_MAX_AGE, createSessionToken, passwordMatches, verifySessionToken } from "./gate";

beforeEach(() => {
  vi.stubEnv("SITE_PASSWORD", "hokage-only");
  vi.stubEnv("AUTH_SECRET", "test-secret");
});

afterEach(() => vi.unstubAllEnvs());

describe("passwordMatches", () => {
  it("accepts only the exact password", async () => {
    expect(await passwordMatches("hokage-only")).toBe(true);
    expect(await passwordMatches("hokage-onl")).toBe(false);
    expect(await passwordMatches("")).toBe(false);
  });
});

describe("session tokens", () => {
  it("never contain the password or the secret", async () => {
    const token = await createSessionToken();
    expect(token).not.toContain("hokage");
    expect(token).not.toContain("test-secret");
  });

  it("verify until they expire", async () => {
    const now = Date.now();
    const token = await createSessionToken(now);
    expect(await verifySessionToken(token, now)).toBe(true);
    expect(await verifySessionToken(token, now + GATE_MAX_AGE * 1000)).toBe(false);
  });

  it("reject tampering", async () => {
    const token = await createSessionToken();
    const [expires, nonce, signature] = token.split(".");
    expect(await verifySessionToken(`${Number(expires) + 1000}.${nonce}.${signature}`)).toBe(false);
    expect(await verifySessionToken(`${expires}.${nonce}.${signature.slice(0, -2)}AA`)).toBe(false);
    expect(await verifySessionToken("hokage-only")).toBe(false);
    expect(await verifySessionToken(undefined)).toBe(false);
  });

  it("stop working when the password or secret changes", async () => {
    const token = await createSessionToken();
    vi.stubEnv("SITE_PASSWORD", "new-password");
    expect(await verifySessionToken(token)).toBe(false);
    vi.stubEnv("SITE_PASSWORD", "hokage-only");
    vi.stubEnv("AUTH_SECRET", "rotated");
    expect(await verifySessionToken(token)).toBe(false);
  });
});
