import { readFileSync } from "node:fs";
import { createCanvas } from "@napi-rs/canvas";
import { beforeAll, describe, expect, it } from "vitest";
import { periodFromParts } from "../period";
import { fillDays, normalizeTime, releaseKept } from "./fill";
import { locateGrid, prepareUpload, readDtr } from "./parse";
import { buildDtrPdf } from "./pdf";
import { TIME_FIELDS, emptyDay, type DayRow } from "./types";

const july = periodFromParts(7, 2026, 1, 31);
/** Narrow 1s side by side are what the reader used to drop or merge. */
const HARD: Record<number, [string, string]> = {
  1: ["07:11", "05:11"],
  2: ["06:11", "04:11"],
  3: ["07:17", "04:41"],
  6: ["07:01", "05:01"],
  7: ["07:31", "04:31"],
};
const days = fillDays([], july).map((day) => (HARD[day.day] ? { ...day, amIn: HARD[day.day][0], pmOut: HARD[day.day][1] } : day));
let upload: Buffer;

beforeAll(async () => {
  const blank = Array.from({ length: 31 }, (_, index) => emptyDay(index + 1));
  upload = await buildDtrPdf(readFileSync("assets/dtr/form-31.pdf"), "application/pdf", blank, days, july, "HEAD, OFFICER", {
    name: "DELA CRUZ, JUAN P.",
    period: "July 1 - 31 , 2026",
  });
});

const times = (rows: DayRow[]) => rows.map((row) => [row.day, row.label, ...TIME_FIELDS.map((field) => (row.keep.includes(field) ? "unread" : row[field]))].join(" "));

describe("reading an upload", () => {
  it("reads every printed time from a PDF", async () => {
    expect(times((await readDtr(upload, "application/pdf")).recognized)).toEqual(times(days));
  }, 60_000);

  it("reads every printed time from a smaller, compressed picture", async () => {
    const { canvas } = await prepareUpload(upload, "application/pdf");
    const small = createCanvas(1240, Math.round((canvas.height * 1240) / canvas.width));
    small.getContext("2d").drawImage(canvas, 0, 0, small.width, small.height);
    expect(times((await readDtr(small.toBuffer("image/jpeg", 60), "image/jpeg")).recognized)).toEqual(times(days));
  }, 60_000);

  it("does not mistake the pale times of a blurry picture for empty cells", async () => {
    const { canvas } = await prepareUpload(upload, "application/pdf");
    const blurry = createCanvas(1240, Math.round((canvas.height * 1240) / canvas.width));
    const context = blurry.getContext("2d");
    context.filter = "blur(1.2px)";
    context.drawImage(canvas, 0, 0, blurry.width, blurry.height);
    const { recognized } = await readDtr(blurry.toBuffer("image/jpeg", 40), "image/jpeg");
    for (const day of days) {
      for (const field of TIME_FIELDS) {
        const read = recognized[day.day - 1];
        expect(read.keep.includes(field) ? "unread" : read[field], `day ${day.day} ${field}`).toSatisfy((value) => value === day[field] || (value === "unread" && day[field] !== ""));
      }
    }
  }, 60_000);

  it("sends a picture of a time it cannot read", async () => {
    const { canvas, tables } = await locateGrid(upload, "application/pdf");
    const { cols, rows } = tables[0];
    const context = canvas.getContext("2d");
    context.fillStyle = "#222";
    context.fillRect(cols[4] + 30, rows[1] + 14, 50, 12);
    const read = await readDtr(canvas.toBuffer("image/png"), "image/png");
    expect(read.recognized[1].keep).toEqual(["pmOut"]);
    expect(Object.keys(read.printed)).toEqual(["2-pmOut"]);
    expect(read.printed["2-pmOut"]).toMatch(/^data:image\/png;base64,.{50}/);
  }, 60_000);

  it("never takes hour 0 for a time", () => {
    expect(normalizeTime("051")).toBe("");
    expect(normalizeTime("00:24")).toBe("");
    expect(normalizeTime("0511")).toBe("05:11");
  });
});

describe("a printed time the reader could not read", () => {
  const recognized = days.map((day) => (day.day === 2 ? { ...day, pmOut: "", keep: ["pmOut" as const] } : day));

  it("is replaced on the PDF by what the user types", async () => {
    const typed = fillDays(recognized, july).map((day) => (day.day === 2 ? { ...day, pmOut: "04:58" } : day));
    const pdf = await buildDtrPdf(upload, "application/pdf", recognized, typed, july);
    expect((await readDtr(pdf, "application/pdf")).recognized[1]).toMatchObject({ amIn: "06:11", pmOut: "04:58", keep: [] });
  }, 60_000);

  it("stays as printed when the user leaves it blank", async () => {
    const pdf = await buildDtrPdf(upload, "application/pdf", recognized, fillDays(recognized, july), july);
    expect((await readDtr(pdf, "application/pdf")).recognized[1]).toMatchObject({ amIn: "06:11", pmOut: "04:11", keep: [] });
  }, 60_000);

  it("gets a time of its own once the upload is removed", () => {
    const edited = fillDays(recognized, july).map((day) => (day.day === 3 ? { ...day, amIn: "08:00" } : day));
    const released = releaseKept(recognized, edited, july);
    expect(released.recognized.every((day) => !day.keep.length)).toBe(true);
    expect(released.days[1].keep).toEqual([]);
    expect(released.days[1].pmOut).toMatch(/^\d\d:\d\d$/);
    expect(released.days[2].amIn).toBe("08:00");
  });
});
