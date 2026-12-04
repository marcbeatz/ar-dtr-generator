import { describe, expect, it, vi } from "vitest";
import { AI_MESSAGES, AiError } from "../ai/gemini";
import type { GenerateRequest, PolishRequest, Turn } from "./ai";
import { runGenerate, runPolish } from "./ai-run";
import { REPORT_SCHEMA, STEP_SCHEMA } from "./prompts";

const context = { position: "ITO II", project: "NGP", period: "December 1-15, 2026" };

const polish: PolishRequest = {
  context,
  bullets: [
    { id: "0-0", section: "eFPS", text: "fixed login", children: [] },
    { id: "0-1", section: "eFPS", text: "tested quarter", children: [] },
  ],
};

const both = { bullets: [{ id: "0-0", text: "Fixed the “login” error.", children: ["• Ran 12 cases"] }, { id: "0-1", text: "Tested the quarter", children: [] }] };

describe("runPolish", () => {
  it("returns the polished bullets, cleaned", async () => {
    const ask = vi.fn().mockResolvedValue(both);
    expect(await runPolish(polish, ask)).toEqual([
      { id: "0-0", text: 'Fixed the "login" error', children: ["Ran 12 cases"] },
      { id: "0-1", text: "Tested the quarter", children: [] },
    ]);
  });

  it("retries once when a bullet is missing", async () => {
    const ask = vi.fn().mockResolvedValueOnce({ bullets: both.bullets.slice(0, 1) }).mockResolvedValueOnce(both);
    expect(await runPolish(polish, ask)).toHaveLength(2);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("retries once when the AI answer is not valid JSON", async () => {
    const ask = vi.fn().mockRejectedValueOnce(new AiError(502, AI_MESSAGES.invalid)).mockResolvedValueOnce(both);
    expect(await runPolish(polish, ask)).toHaveLength(2);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("does not retry when Gemini is busy", async () => {
    const ask = vi.fn().mockRejectedValue(new AiError(429, AI_MESSAGES.busy));
    await expect(runPolish(polish, ask)).rejects.toMatchObject({ status: 429 });
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("gives up after two bad answers", async () => {
    const ask = vi.fn().mockResolvedValue({ bullets: [] });
    await expect(runPolish(polish, ask)).rejects.toMatchObject({ status: 502, message: AI_MESSAGES.invalid });
    expect(ask).toHaveBeenCalledTimes(2);
  });
});

const turns = (count: number): Turn[] => Array.from({ length: count }, (_, index) => ({ question: `Q${index}`, answer: "A" }));
const generate = (extra: Partial<GenerateRequest> = {}): GenerateRequest => ({
  context: { ...context, intro: "Intro" },
  projects: ["NGP"],
  notes: [{ project: "NGP", text: "login fixes" }],
  turns: [],
  finish: false,
  style: [],
  ...extra,
});
const report = { sections: [{ heading: "NGP", bullets: [{ text: "Fixed the login", children: [] }] }] };

describe("runGenerate", () => {
  it("passes on a follow-up question", async () => {
    const ask = vi.fn().mockResolvedValue({ kind: "question", question: "Ilang test cases?" });
    expect(await runGenerate(generate(), ask)).toEqual({ question: "Ilang test cases?" });
    expect(ask.mock.calls[0][1]).toBe(STEP_SCHEMA);
  });

  it("still allows a question after 4 turns", async () => {
    const ask = vi.fn().mockResolvedValue({ kind: "question", question: "Huling tanong?" });
    expect(await runGenerate(generate({ turns: turns(4) }), ask)).toEqual({ question: "Huling tanong?" });
  });

  it("forces the report after 5 turns", async () => {
    const ask = vi.fn().mockResolvedValue(report);
    expect(await runGenerate(generate({ turns: turns(5) }), ask)).toEqual({ report });
    expect(ask.mock.calls[0][1]).toBe(REPORT_SCHEMA);
    expect(ask.mock.calls[0][0]).toContain("Write the report now");
  });

  it("forces the report when the user says finish", async () => {
    const ask = vi.fn().mockResolvedValue(report);
    expect(await runGenerate(generate({ finish: true }), ask)).toEqual({ report });
    expect(ask.mock.calls[0][1]).toBe(REPORT_SCHEMA);
  });

  it("uses the project names as the user typed them", async () => {
    const ask = vi.fn().mockResolvedValue({
      kind: "report",
      sections: [
        { heading: " ngp ", bullets: [{ text: "Fixed — the login.", children: [] }] },
        { heading: "MEETINGS", bullets: [{ text: "Sprint review", children: [] }] },
      ],
    });
    expect(await runGenerate(generate(), ask)).toEqual({
      report: {
        sections: [
          { heading: "NGP", bullets: [{ text: "Fixed - the login", children: [] }] },
          { heading: "MEETINGS", bullets: [{ text: "Sprint review", children: [] }] },
        ],
      },
    });
  });

  it("matches headings to typed projects despite dashes and case, and merges repeats", async () => {
    const ask = vi.fn().mockResolvedValue({
      sections: [
        { heading: "eFPS – Phase 2", bullets: [{ text: "Tested A", children: [] }] },
        { heading: "EFPS PHASE 2", bullets: [{ text: "Tested B", children: [] }] },
        { heading: "Extra ✅ work", bullets: [{ text: "Tested C", children: [] }] },
      ],
    });
    const result = await runGenerate(generate({ projects: ["eFPS Phase 2"], finish: true }), ask);
    expect(result).toEqual({
      report: {
        sections: [
          { heading: "eFPS Phase 2", bullets: [{ text: "Tested A", children: [] }, { text: "Tested B", children: [] }] },
          { heading: "Extra work", bullets: [{ text: "Tested C", children: [] }] },
        ],
      },
    });
  });

  it("retries once on an empty report, then gives up", async () => {
    const ask = vi.fn().mockResolvedValue({ sections: [{ heading: "NGP", bullets: [] }] });
    await expect(runGenerate(generate({ finish: true }), ask)).rejects.toMatchObject({ status: 502, message: AI_MESSAGES.invalid });
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("retries when a step comes back as a question with no text", async () => {
    const ask = vi.fn().mockResolvedValueOnce({ kind: "question", question: " " }).mockResolvedValueOnce({ kind: "question", question: "Ano'ng status?" });
    expect(await runGenerate(generate(), ask)).toEqual({ question: "Ano'ng status?" });
  });
});
