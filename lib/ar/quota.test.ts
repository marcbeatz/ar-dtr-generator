import { afterEach, describe, expect, it, vi } from "vitest";
import { left, manilaDay, remaining, spend, spent, usageFrom, USAGE_KEY } from "./quota";

const morning = new Date("2026-12-04T01:00:00Z");
const nextDay = new Date("2026-12-04T16:30:00Z");

describe("manilaDay", () => {
  it("uses Manila time, eight hours ahead of UTC", () => {
    expect(manilaDay(new Date("2026-12-04T15:59:00Z"))).toBe("2026-12-04");
    expect(manilaDay(new Date("2026-12-04T16:00:00Z"))).toBe("2026-12-05");
  });
});

describe("usageFrom", () => {
  const stored = { day: "2026-12-04", polish: 3, generate: 1 };

  it("keeps the counts on the same Manila day", () => {
    expect(usageFrom(stored, morning)).toEqual(stored);
  });

  it("starts over on a new day", () => {
    expect(usageFrom(stored, nextDay)).toEqual({ day: "2026-12-05", polish: 0, generate: 0 });
  });

  it("treats bad data as nothing used", () => {
    for (const bad of [null, "garbage", { day: 1 }, { day: "2026-12-04", polish: "x", generate: 0 }]) {
      expect(usageFrom(bad, morning)).toEqual({ day: "2026-12-04", polish: 0, generate: 0 });
    }
  });
});

describe("left and spent", () => {
  it("counts down from 5 and never below 0", () => {
    expect(left({ day: "d", polish: 2, generate: 0 }, "polish")).toBe(3);
    expect(left({ day: "d", polish: 7, generate: 0 }, "polish")).toBe(0);
  });

  it("keeps polish and generate apart", () => {
    let usage = usageFrom(null, morning);
    for (let i = 0; i < 5; i += 1) usage = spent(usage, "polish");
    expect(left(usage, "polish")).toBe(0);
    expect(left(usage, "generate")).toBe(5);
  });
});

describe("remaining and spend", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("saves each use in the browser", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) },
    });
    spend("generate", morning);
    expect(remaining("generate", morning)).toBe(4);
    expect(JSON.parse(store.get(USAGE_KEY)!)).toEqual({ day: "2026-12-04", polish: 0, generate: 1 });
  });

  it("never throws when storage is blocked", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("window", { localStorage: { getItem: blocked, setItem: blocked } });
    expect(remaining("polish", morning)).toBe(5);
    expect(() => spend("polish", morning)).not.toThrow();
  });
});
