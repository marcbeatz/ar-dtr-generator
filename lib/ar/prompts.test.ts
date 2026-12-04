import { describe, expect, it } from "vitest";
import type { GenerateRequest, PolishRequest } from "./ai";
import { BANNED_WORDS, generatePrompt, polishPrompt } from "./prompts";

const context = { position: "ITO II / SG 22", project: "National Government Portal", period: "December 1-15, 2026" };

const polish: PolishRequest = {
  context,
  bullets: [
    { id: "0-0", section: "eFPS", text: "fixed login bug", children: ["on staging"] },
    { id: "1-0", section: "MEETINGS", text: "sprint review", children: [] },
  ],
};

const generate = (extra: Partial<GenerateRequest> = {}): GenerateRequest => ({
  context: { ...context, intro: "Handled development systems testing:" },
  projects: ["NGP", "eGov App"],
  notes: [
    { project: "NGP", text: "login fixes" },
    { project: "eGov App", text: "push notifs" },
  ],
  turns: [],
  finish: false,
  style: ["Tested the quarter selector"],
  ...extra,
});

describe("polishPrompt", () => {
  const prompt = polishPrompt(polish);

  it("lists every bullet with its id", () => {
    for (const bullet of polish.bullets) {
      expect(prompt).toContain(bullet.id);
      expect(prompt).toContain(bullet.text);
    }
    expect(prompt).toContain("on staging");
  });

  it("forbids every banned word", () => {
    for (const word of BANNED_WORDS) expect(prompt).toContain(word);
  });

  it("names the cutoff period", () => {
    expect(prompt).toContain("December 1-15, 2026");
  });
});

describe("generatePrompt", () => {
  it("asks for the report only when it must finish", () => {
    const prompt = generatePrompt(generate(), true);
    expect(prompt).toContain("Write the report now");
    expect(prompt).not.toContain("ask one follow-up question");
  });

  it("may ask a question while turns are left", () => {
    expect(generatePrompt(generate(), false)).toContain("ask one follow-up question");
  });

  it("includes the questions, answers and skipped ones", () => {
    const prompt = generatePrompt(
      generate({
        turns: [
          { question: "Ilang test cases?", answer: "12" },
          { question: "Na-deploy na ba?", answer: null },
        ],
      }),
      false,
    );
    expect(prompt).toContain("Ilang test cases?");
    expect(prompt).toContain("12");
    expect(prompt).toContain("Na-deploy na ba?");
    expect(prompt).toContain("(skipped)");
  });

  it("includes each project, its notes and the style samples", () => {
    const prompt = generatePrompt(generate(), false);
    for (const name of ["NGP", "eGov App", "login fixes", "push notifs", "Tested the quarter selector"]) expect(prompt).toContain(name);
  });

  it("forbids every banned word", () => {
    const prompt = generatePrompt(generate(), true);
    for (const word of BANNED_WORDS) expect(prompt).toContain(word);
  });
});
