import { describe, expect, it } from "vitest";
import {
  applyDraft,
  applyPolish,
  BODY_TEXT_LIMIT,
  generateTooLong,
  bulletsForPolish,
  checkPolish,
  cleanText,
  draftToReport,
  parseGenerateRequest,
  parsePolishRequest,
  splitProjects,
  type PolishBullet,
} from "./ai";
import type { Report, ReportBullet, ReportSection } from "./report";

const bullet = (id: string, text: string, extra: Partial<ReportBullet> = {}): ReportBullet => ({ id, text, children: [], images: [], ...extra });
const section = (heading: string, bullets: ReportBullet[], images: string[] = []): ReportSection => ({ heading, images, bullets });

const sample = (): Report => ({
  intro: "Intro line",
  sections: [
    section("eFPS", [bullet("0-0", "A", { children: ["a1"], images: ["i1"] }), bullet("0-1", "", { images: ["i2"] })], ["s1"]),
    section("MEETINGS", [bullet("1-0", "B")]),
  ],
});

describe("cleanText", () => {
  it("maps smart punctuation and the ellipsis", () => {
    expect(cleanText("“Fixed” the – login… page")).toBe('"Fixed" the - login... page');
  });

  it("strips leading bullet markers and collapses line breaks", () => {
    expect(cleanText("- Tested login\n page")).toBe("Tested login page");
  });

  it("removes characters the PDF cannot print", () => {
    expect(cleanText("• Fixed ✅ bug →")).toBe("Fixed bug");
  });

  it("drops trailing periods", () => {
    expect(cleanText("Tested the module.")).toBe("Tested the module");
  });
});

describe("bulletsForPolish", () => {
  it("sends only bullets with text, keyed by id and section", () => {
    expect(bulletsForPolish(sample())).toEqual([
      { id: "0-0", section: "eFPS", text: "A", children: ["a1"] },
      { id: "1-0", section: "MEETINGS", text: "B", children: [] },
    ]);
  });
});

describe("checkPolish", () => {
  const sent: PolishBullet[] = bulletsForPolish(sample());
  const back = (ids: string[]) => ids.map((id) => ({ id, text: `new ${id}`, children: [] }));

  it("accepts every id back once, in any order", () => {
    expect(checkPolish(sent, back(["1-0", "0-0"]))).toBe(true);
  });

  it("rejects a missing id", () => {
    expect(checkPolish(sent, back(["0-0"]))).toBe(false);
  });

  it("rejects an extra id", () => {
    expect(checkPolish(sent, back(["0-0", "1-0", "2-0"]))).toBe(false);
  });

  it("rejects a duplicate id", () => {
    expect(checkPolish(sent, back(["0-0", "0-0", "1-0"]))).toBe(false);
  });

  it("rejects empty text", () => {
    expect(checkPolish(sent, [{ id: "0-0", text: " ", children: [] }, { id: "1-0", text: "B", children: [] }])).toBe(false);
  });
});

describe("applyPolish", () => {
  it("replaces text and children by id and keeps everything else", () => {
    const out = applyPolish(sample(), [
      { id: "1-0", text: "Attended the sprint review", children: [] },
      { id: "0-0", text: "Tested the login page", children: ["Ran 12 test cases", " "] },
    ]);
    expect(out).toEqual({
      intro: "Intro line",
      sections: [
        section(
          "eFPS",
          [bullet("0-0", "Tested the login page", { children: ["Ran 12 test cases"], images: ["i1"] }), bullet("0-1", "", { images: ["i2"] })],
          ["s1"],
        ),
        section("MEETINGS", [bullet("1-0", "Attended the sprint review")]),
      ],
    });
  });

  it("does not change the report it was given", () => {
    const input = sample();
    applyPolish(input, [{ id: "0-0", text: "Changed", children: [] }]);
    expect(input).toEqual(sample());
  });
});

describe("draftToReport", () => {
  it("builds a report with the intro, no images and positional ids", () => {
    expect(draftToReport({ sections: [{ heading: "NGP", bullets: [{ text: "Tested", children: ["x"] }] }] }, "Intro")).toEqual({
      intro: "Intro",
      sections: [section("NGP", [bullet("0-0", "Tested", { children: ["x"] })])],
    });
  });
});

describe("splitProjects", () => {
  it("splits on commas and new lines, trims, and drops blanks and repeats", () => {
    expect(splitProjects("NGP, eGov App\n\n ngp \n")).toEqual(["NGP", "eGov App"]);
  });
});

describe("parsePolishRequest", () => {
  const valid = {
    context: { position: "ITO II", project: "NGP", period: "December 1-15, 2026" },
    bullets: [{ id: "0-0", section: "eFPS", text: "A", children: ["a1"] }],
  };

  it("accepts a valid body", () => {
    expect(parsePolishRequest(valid)).toEqual(valid);
  });

  it("rejects null, a missing context and malformed bullets", () => {
    expect(parsePolishRequest(null)).toBeNull();
    expect(parsePolishRequest({ bullets: valid.bullets })).toBeNull();
    expect(parsePolishRequest({ ...valid, bullets: "x" })).toBeNull();
    expect(parsePolishRequest({ ...valid, bullets: [{ id: "0-0", section: "eFPS", text: "A", children: [1] }] })).toBeNull();
  });
});

describe("parseGenerateRequest", () => {
  const valid = {
    context: { position: "ITO II", project: "NGP", period: "December 1-15, 2026", intro: "Intro" },
    projects: ["NGP"],
    notes: [{ project: "NGP", text: "did things" }],
    turns: [{ question: "Ilan?", answer: null }],
    finish: false,
  };

  it("accepts a skipped answer and defaults style to empty", () => {
    expect(parseGenerateRequest(valid)).toEqual({ ...valid, style: [] });
  });

  it("rejects no projects and a non-text answer", () => {
    expect(parseGenerateRequest({ ...valid, projects: [] })).toBeNull();
    expect(parseGenerateRequest({ ...valid, turns: [{ question: "Ilan?", answer: 3 }] })).toBeNull();
  });
});

describe("applyDraft", () => {
  const draft = draftToReport({ sections: [{ heading: "eFPS", bullets: [{ text: "Tested the login", children: [] }] }] }, "Intro");

  it("adds to an editor that has only screenshots without losing them", () => {
    const current: Report = { intro: "", sections: [section("eFPS", [bullet("0-0", "", { images: ["shot"] })], ["top"])] };
    const out = applyDraft(current, draft, "add");
    expect(out.sections).toHaveLength(1);
    expect(out.sections[0].images).toEqual(["top"]);
    expect(out.sections[0].bullets.map((entry) => entry.images)).toEqual([["shot"], []]);
    expect(out.sections[0].bullets[1].text).toBe("Tested the login");
  });

  it("replaces everything but the intro on replace", () => {
    const current: Report = { intro: "Mine", sections: [section("Old", [bullet("0-0", "x")])] };
    expect(applyDraft(current, draft, "replace")).toEqual({ intro: "Mine", sections: draft.sections });
  });
});

describe("generateTooLong", () => {
  const request = (text: string) => ({
    context: { position: "p", project: "q", period: "r", intro: "i" },
    projects: ["NGP"],
    notes: [{ project: "NGP", text }],
    turns: [],
    finish: false,
    style: [],
  });

  it("flags a request the server would refuse", () => {
    expect(generateTooLong(request("x".repeat(BODY_TEXT_LIMIT)))).toBe(true);
    expect(generateTooLong(request("short notes"))).toBe(false);
  });
});
