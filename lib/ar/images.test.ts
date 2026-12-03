import { describe, expect, it } from "vitest";
import { fitWithin, missingImages, payloadCheck } from "./images";
import type { Report } from "./report";

describe("fitWithin", () => {
  it("shrinks the long edge to the limit", () => {
    expect(fitWithin(3200, 1600, 1600)).toEqual({ width: 1600, height: 800 });
    expect(fitWithin(1000, 3000, 1600)).toEqual({ width: 533, height: 1600 });
  });

  it("never upscales", () => {
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });
});

describe("payloadCheck", () => {
  it("counts the fewest largest images to drop", () => {
    expect(payloadCheck([3e6, 1e6, 5e5], 1000)).toEqual({ ok: false, totalBytes: 4_501_000, removeCount: 1 });
  });

  it("passes under the limit", () => {
    expect(payloadCheck([1e6], 1000).ok).toBe(true);
  });
});

describe("missingImages", () => {
  it("lists ids with no stored image", () => {
    const report: Report = {
      intro: "",
      sections: [{ heading: "MEETINGS", images: ["a"], bullets: [{ id: "0-0", text: "Standup", children: [], images: ["b"] }] }],
    };
    expect(missingImages(report, new Set(["a"]))).toEqual(["b"]);
  });
});
