import { createCanvas } from "@napi-rs/canvas";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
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
