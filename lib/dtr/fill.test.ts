import { describe, expect, it } from "vitest";
import { periodFromParts } from "../period";
import { blankFormDays, fillDays } from "./fill";
import { emptyDay } from "./types";

const december = periodFromParts(12, 2026, 16, 31);
const printed = (days: number) => Array.from({ length: days }, (_, index) => emptyDay(index + 1));

describe("fillDays", () => {
  it("fills day 31 on a new form when the month has one", () => {
    const days = fillDays([], december);
    expect(days).toHaveLength(31);
    expect(days[30]).toMatchObject({ day: 31, label: "", amOut: "12:00", pmIn: "1:00" });
    expect(days[30].amIn).not.toBe("");
    expect(days[30].pmOut).not.toBe("");
  });

  it("keeps the 30-row form for shorter months", () => {
    expect(fillDays([], periodFromParts(11, 2026, 16, 30))).toHaveLength(30);
    expect(fillDays([], periodFromParts(2, 2026, 16, 28))).toHaveLength(30);
  });

  it("follows the rows printed on an upload", () => {
    expect(fillDays(printed(30), december)).toHaveLength(30);
    expect(fillDays(printed(31), december)).toHaveLength(31);
  });

  it("follows the new form once the upload is removed", () => {
    expect(fillDays(printed(30), december, blankFormDays(december))).toHaveLength(31);
  });
});
