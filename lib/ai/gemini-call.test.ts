import { afterEach, describe, expect, it, vi } from "vitest";

const generateContent = vi.fn();
const constructed: unknown[] = [];
vi.mock("@google/genai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@google/genai")>()),
  GoogleGenAI: class {
    models = { generateContent };
    constructor(options: unknown) {
      constructed.push(options);
    }
  },
}));

const { askGemini } = await import("./gemini");

describe("askGemini call", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    generateContent.mockReset();
    constructed.length = 0;
  });

  it("gives up fast enough to finish inside the 60 second route limit", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    generateContent.mockResolvedValue({ text: '{"ok":true}' });
    await expect(askGemini("prompt", { type: "object" })).resolves.toEqual({ ok: true });
    expect(constructed[0]).toMatchObject({ apiKey: "test-key", httpOptions: { timeout: 45_000, retryOptions: { attempts: 1 } } });
    expect(generateContent.mock.calls[0][0]).toMatchObject({
      model: "gemini-3.6-flash",
      contents: "prompt",
      config: { responseMimeType: "application/json", responseJsonSchema: { type: "object" }, thinkingConfig: { thinkingLevel: "LOW" } },
    });
  });
});
