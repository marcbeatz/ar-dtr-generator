import { describe, expect, it } from "vitest";
import { currentHalfMonth } from "./period";

describe("currentHalfMonth", () => {
  it("picks the second half after the 15th", () => {
    expect(currentHalfMonth(new Date(2026, 10, 20)).label).toBe("November 16-30, 2026");
  });

  it("picks the first half up to the 15th", () => {
    expect(currentHalfMonth(new Date(2026, 1, 3)).label).toBe("February 1-15, 2026");
    expect(currentHalfMonth(new Date(2026, 1, 15)).label).toBe("February 1-15, 2026");
  });
});
