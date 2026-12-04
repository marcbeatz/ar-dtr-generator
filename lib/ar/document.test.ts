import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/core";
import { dehydrate, docToReport, hydrate, imageIds, reportToDoc } from "./document";
import type { Report } from "./report";

const text = (value: string): JSONContent => ({ type: "text", text: value });
const paragraph = (value: string): JSONContent => ({ type: "paragraph", content: [text(value)] });
const heading = (value: string): JSONContent => ({ type: "heading", attrs: { level: 2 }, content: [text(value)] });
const image = (id: string, src?: string): JSONContent => ({ type: "image", attrs: src ? { id, src } : { id } });
const item = (value: string, ...rest: JSONContent[]): JSONContent => ({ type: "listItem", content: [paragraph(value), ...rest] });
const list = (...items: JSONContent[]): JSONContent => ({ type: "bulletList", content: items });
const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });

const INTRO = "Handled development systems testing of the following features identified in eGov systems:";

describe("docToReport", () => {
  it("maps intro, sections, bullets and children", () => {
    const result = docToReport(
      doc(paragraph(INTRO), heading("eFPS"), list(item("Require the quarter", list(item("Filers must select a quarter"))))),
    );
    expect(result).toEqual({
      intro: INTRO,
      sections: [
        {
          heading: "eFPS",
          images: [],
          bullets: [{ id: "0-0", text: "Require the quarter", children: ["Filers must select a quarter"], images: [] }],
        },
      ],
    });
  });

  it("flattens lists deeper than two levels", () => {
    const result = docToReport(doc(heading("eFPS"), list(item("A", list(item("B", list(item("C"))))))));
    expect(result.sections[0].bullets[0].children).toEqual(["B", "C"]);
  });

  it("attaches images to bullet or section", () => {
    const result = docToReport(
      doc(heading("MEETINGS"), image("m0"), list(item("eFPS Daily Standup", image("m1"))), image("m2")),
    );
    expect(result.sections[0].images).toEqual(["m0"]);
    expect(result.sections[0].bullets[0].images).toEqual(["m1", "m2"]);
  });

  it("puts an image before any heading in an untitled section", () => {
    expect(docToReport(doc(image("x"))).sections).toEqual([{ heading: "", images: ["x"], bullets: [] }]);
  });

  it("turns a paragraph after a heading into a bullet", () => {
    const result = docToReport(doc(heading("eFPS"), paragraph("Update the version number to 47.02")));
    expect(result.sections[0].bullets.map((bullet) => bullet.text)).toEqual(["Update the version number to 47.02"]);
  });
});

describe("reportToDoc", () => {
  it("round-trips", () => {
    const report: Report = {
      intro: INTRO,
      sections: [
        {
          heading: "eFPS",
          images: ["s1"],
          bullets: [
            { id: "0-0", text: "Require the quarter", children: ["Filers must select a quarter"], images: ["b1"] },
            { id: "0-1", text: "Update the version number to 47.02", children: [], images: [] },
          ],
        },
      ],
    };
    expect(docToReport(reportToDoc(report))).toEqual(report);
  });
});

describe("image helpers", () => {
  const sample = doc(heading("MEETINGS"), image("m0", "blob:old"), list(item("Standup", image("m1", "blob:old"))), image("m2"));

  it("dehydrate removes src and hydrate restores it", () => {
    const dry = dehydrate(sample);
    expect(JSON.stringify(dry)).not.toContain("blob:old");
    const wet = hydrate(dry, (id) => `blob:${id}`);
    expect(JSON.stringify(wet)).toContain('"src":"blob:m1"');
    expect(JSON.stringify(sample)).toContain("blob:old");
  });

  it("lists image ids in document order", () => {
    expect(imageIds(sample)).toEqual(["m0", "m1", "m2"]);
  });
});
