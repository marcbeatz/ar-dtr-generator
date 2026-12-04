import { createCanvas } from "@napi-rs/canvas";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { openPdf } from "../extract";
import { buildArPdf, type ArPdfInput } from "./pdf";

const people = {
  name: "Marc Louie J. Asoy",
  position: "ITO II / SG 22",
  project: "National Government Portal",
  bureau: "Government Digital Transformation Bureau",
  period: "November 16-30, 2026",
  submittedName: "Marc Louie J. Asoy",
  submittedTitle: "Information Technology Officer II",
  approvedName: "Ahmed Genesis F. Simon",
  approvedTitle: "Supervising Director, NGP",
  intro: "Handled development systems testing of the following features identified in eGov systems:",
};

function jpeg() {
  const canvas = createCanvas(1200, 800);
  const context = canvas.getContext("2d");
  context.fillStyle = "#3a6";
  context.fillRect(0, 0, 1200, 800);
  return canvas.toBuffer("image/jpeg");
}

async function pages(bytes: Buffer) {
  return (await PDFDocument.load(bytes)).getPageCount();
}

async function pageTexts(bytes: Buffer) {
  const doc = await openPdf(new Uint8Array(bytes));
  const texts: string[] = [];
  for (let number = 1; number <= doc.numPages; number += 1) {
    const { items } = await (await doc.getPage(number)).getTextContent();
    texts.push(items.map((item) => item.str).join(" ").replace(/\s+/g, " "));
  }
  return texts;
}

describe("buildArPdf", () => {
  it("builds without an upload", async () => {
    const input: ArPdfInput = {
      ...people,
      sections: [
        {
          heading: "eFPS",
          images: [],
          bullets: [
            { text: "Require the quarter", children: ["Filers must select a quarter"], images: [] },
            { text: "Update the version number to 47.02", children: [], images: [] },
            { text: "Mark the date of incorporation as required", children: [], images: [] },
          ],
        },
        {
          heading: "MEETINGS",
          images: [],
          bullets: [
            { text: "eFPS Daily Standup", children: [], images: [] },
            { text: "OUEG Devs Alignment", children: [], images: [] },
          ],
        },
      ],
    };
    expect(await pages(await buildArPdf(input))).toBe(1);
  });

  it("numbers pages in the footer and capitalises the signatories", async () => {
    const text = await pageTexts(await buildArPdf({ ...people, sections: [] }));
    expect(text).toHaveLength(1);
    expect(text[0]).toContain("Monthly AR | Page 1 of 1");
    expect(text[0]).toContain("MARC LOUIE J. ASOY");
    expect(text[0]).toContain("AHMED GENESIS F. SIMON");
  });

  it("moves a heading and a line with its picture to the page they introduce", async () => {
    const photo = jpeg();
    const filler = Array.from({ length: 26 }, (_, index) => ({ text: `Task ${index + 1}`, children: [], images: [] }));
    const input: ArPdfInput = {
      ...people,
      sections: [
        { heading: "eFPS", images: [], bullets: filler },
        { heading: "MEETINGS", images: [], bullets: [{ text: "eFPS Daily Standup", children: [], images: [photo] }] },
      ],
    };
    const text = await pageTexts(await buildArPdf(input));
    expect(text).toHaveLength(2);
    expect(text[0]).toContain("Task 26");
    expect(text[0]).not.toContain("MEETINGS");
    expect(text[1]).toContain("MEETINGS");
    expect(text[1]).toContain("eFPS Daily Standup");
  });

  it("starts a new page when the signatures do not fit under the last lines", async () => {
    const filler = Array.from({ length: 26 }, (_, index) => ({ text: `Task ${index + 1}`, children: [], images: [] }));
    const text = await pageTexts(await buildArPdf({ ...people, sections: [{ heading: "eFPS", images: [], bullets: filler }] }));
    expect(text).toHaveLength(2);
    expect(text[0]).not.toContain("SUBMITTED BY:");
    expect(text[1]).toContain("SUBMITTED BY:");
    expect(text[1]).toContain("Monthly AR | Page 2 of 2");
  });

  it("paginates with images and section images", async () => {
    const photo = jpeg();
    const input: ArPdfInput = {
      ...people,
      sections: [
        {
          heading: "MEETINGS",
          images: [photo],
          bullets: Array.from({ length: 12 }, (_, index) => ({ text: `Meeting ${index + 1}`, children: [], images: [photo] })),
        },
      ],
    };
    expect(await pages(await buildArPdf(input))).toBeGreaterThanOrEqual(3);
  });
});
