import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { inkRatio } from "../extract";
import { periodFromParts } from "../period";
import { fillDays } from "./fill";
import { locateGrid, workFromHomeDays } from "./parse";
import { buildDtrPdf } from "./pdf";
import { measureRule } from "./style";
import { pageImage } from "./surface";
import { TIME_FIELDS, emptyDay } from "./types";

const FORMS = [
  { file: "assets/dtr/form.pdf", days: 30 },
  { file: "assets/dtr/form-31.pdf", days: 31 },
];

async function locate(bytes: Uint8Array) {
  const pdf = await PDFDocument.load(bytes);
  return locateGrid(pageImage(pdf, pdf.getPages()[0])!.jpeg, "image/jpeg");
}

/** Days outside the cutoff are printed as they are, so the blank forms themselves have to be clean. */
describe.each(FORMS)("blank DTR form with $days days", ({ file, days }) => {
  it("has every column rule, and nothing else, in every day row of both copies", async () => {
    const { image, tables } = await locate(readFileSync(file));
    expect(tables).toHaveLength(2);

    const problems: string[] = [];
    tables.forEach(({ cols, rows }, copy) => {
      // One rule above each day, one above the total and one below it.
      expect(rows).toHaveLength(days + 2);
      for (let index = 0; index < days; index += 1) {
        const where = `copy ${copy + 1}, day ${index + 1}`;
        for (const column of [2, 3, 4, 5, 6]) {
          for (const share of [0.25, 0.5, 0.75]) {
            const y = Math.round(rows[index] + (rows[index + 1] - rows[index]) * share);
            const thickness = measureRule(image, cols[column], y, true)?.thickness ?? 0;
            if (thickness < 3 || thickness > 4.5) problems.push(`${where}: rule ${column} is ${thickness.toFixed(2)}px`);
          }
        }
        if (inkRatio(image, cols[0], rows[index], cols[1], rows[index + 1]) === 0) problems.push(`${where}: no day number`);
        for (let column = 1; column < 7; column += 1) {
          if (inkRatio(image, cols[column], rows[index], cols[column + 1], rows[index + 1]) > 0) problems.push(`${where}: ink in cell ${column}`);
        }
      }
      for (const day of workFromHomeDays(image, cols, rows)) problems.push(`copy ${copy + 1}, day ${day}: WFH mark`);
    });
    expect(problems).toEqual([]);
  });
});

it("prints day 31 on both copies of a new form", async () => {
  const period = periodFromParts(12, 2026, 16, 31);
  const blank = Array.from({ length: 31 }, (_, index) => emptyDay(index + 1));
  const pdf = await buildDtrPdf(readFileSync("assets/dtr/form-31.pdf"), "application/pdf", blank, fillDays([], period), period, "HEAD, OFFICER", {
    name: "TEST",
    period: "December 16 - 31 , 2026",
  });
  const { image, tables } = await locate(pdf);
  expect(tables).toHaveLength(2);
  for (const { cols, rows } of tables) {
    TIME_FIELDS.forEach((_, cell) => expect(inkRatio(image, cols[cell + 1], rows[30], cols[cell + 2], rows[31])).toBeGreaterThan(0.03));
  }
});
