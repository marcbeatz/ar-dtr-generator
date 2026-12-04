import { describe, expect, it } from "vitest";
import { arrangeReport, isEmptyReport, mergeSection, sectionFromCommits } from "./arrange";
import type { Report, ReportBullet, ReportSection } from "./report";
import { unprintable } from "./text";

const INTRO = "Handled development systems testing of the following features identified in eGov systems:";
const bullet = (text: string, extra: Partial<ReportBullet> = {}): ReportBullet => ({ id: "x", text, children: [], images: [], ...extra });
const section = (heading: string, bullets: ReportBullet[], images: string[] = []): ReportSection => ({ heading, images, bullets });
const report = (...sections: ReportSection[]): Report => ({ intro: INTRO, sections });
const arrange = (input: Report) => arrangeReport(input, { intro: INTRO });

describe("arrangeReport", () => {
  it("cleans whitespace and trailing periods", () => {
    const { report: out } = arrange(
      report(section("eFPS", [bullet("  Require  the quarter. ", { children: ["Filers must select."] }), bullet("Update the version number to 47.02")])),
    );
    expect(out.sections[0].bullets[0].text).toBe("Require the quarter");
    expect(out.sections[0].bullets[0].children).toEqual(["Filers must select"]);
    expect(out.sections[0].bullets[1].text).toBe("Update the version number to 47.02");
  });

  it("drops empty bullets and keeps their images", () => {
    const { report: out } = arrange(report(section("eFPS", [bullet("A", { images: ["a"] }), bullet(" ", { images: ["b"] })])));
    expect(out.sections[0].bullets).toHaveLength(1);
    expect(out.sections[0].bullets[0].images).toEqual(["a", "b"]);
  });

  it("moves images of an empty first bullet to the section", () => {
    const { report: out } = arrange(report(section("eFPS", [bullet("", { images: ["a"] }), bullet("B")])));
    expect(out.sections[0].images).toEqual(["a"]);
  });

  it("merges exact duplicates", () => {
    const { report: out } = arrange(
      report(section("eFPS", [bullet("Require the quarter", { children: ["x"] }), bullet("require the quarter", { children: ["y"] })])),
    );
    expect(out.sections[0].bullets).toHaveLength(1);
    expect(out.sections[0].bullets[0].children).toEqual(["x", "y"]);
  });

  it("drops sections with no bullets and no images", () => {
    const { report: out } = arrange(report(section("Empty", []), section("eFPS", [bullet("A")])));
    expect(out.sections.map((entry) => entry.heading)).toEqual(["eFPS"]);
  });

  it("moves MEETINGS last", () => {
    const { report: out } = arrange(report(section("Meetings", [bullet("Standup")]), section("eFPS", [bullet("A")])));
    expect(out.sections.map((entry) => entry.heading)).toEqual(["eFPS", "Meetings"]);
  });

  it("fills default intro", () => {
    const { report: out } = arrange({ intro: "  ", sections: [section("eFPS", [bullet("A")])] });
    expect(out.intro).toBe(INTRO);
  });

  it("warns about unprintable text", () => {
    const { warnings } = arrange(report(section("eFPS", [bullet("Ship ✅ feature → done"), bullet("Año")])));
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("✅");
    expect(warnings[0]).toContain("→");
  });
});

describe("unprintable", () => {
  it("lists characters plain() would drop, not mapped quotes or dashes", () => {
    expect(unprintable("“Quote” – dash ● ñ")).toEqual([]);
    expect(unprintable("ok ✅ ✅ 😀")).toEqual(["✅", "😀"]);
  });
});

describe("isEmptyReport", () => {
  it("is true for headings only", () => {
    expect(isEmptyReport(report(section("eFPS", []), section("MEETINGS", [bullet("  ")])))).toBe(true);
    expect(isEmptyReport(report(section("eFPS", [bullet("A")])))).toBe(false);
  });
});

describe("sectionFromCommits", () => {
  it("turns pasted commits into a section", () => {
    const result = sectionFromCommits(
      "Require the quarter.\n\nFilers must select a quarter before they can continue.\n\nUpdate the version number to 47.02",
      "eFPS",
    );
    expect(result.heading).toBe("eFPS");
    expect(result.images).toEqual([]);
    expect(result.bullets.map((entry) => entry.text)).toEqual(["Require the quarter", "Update the version number to 47.02"]);
    expect(result.bullets[0].children).toEqual(["Filers must select a quarter before they can continue"]);
  });
});

describe("mergeSection", () => {
  const base = report(section("eFPS", [bullet("Old")], ["s"]), section("MEETINGS", [bullet("Standup")]));
  const incoming = section("efps", [bullet("New")]);

  it("replaces the matching section's bullets and keeps its images", () => {
    const out = mergeSection(base, incoming, "replace");
    expect(out.sections[0]).toMatchObject({ heading: "eFPS", images: ["s"] });
    expect(out.sections[0].bullets.map((entry) => entry.text)).toEqual(["New"]);
  });

  it("adds to the matching section", () => {
    const out = mergeSection(base, incoming, "add");
    expect(out.sections[0].bullets.map((entry) => entry.text)).toEqual(["Old", "New"]);
  });

  it("inserts a new section before MEETINGS", () => {
    const out = mergeSection(base, section("eGov Super App", [bullet("Add payments")]), "replace");
    expect(out.sections.map((entry) => entry.heading)).toEqual(["eFPS", "eGov Super App", "MEETINGS"]);
  });
});
