import { beforeEach, describe, expect, it, vi } from "vitest";

const askGemini = vi.fn();
vi.mock("@/lib/ai/gemini", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/gemini")>()),
  askGemini: (...args: unknown[]) => askGemini(...args),
}));

const { AI_MESSAGES, AiError } = await import("@/lib/ai/gemini");
const polishRoute = await import("./polish/route");
const generateRoute = await import("./generate/route");

const context = { position: "ITO II", project: "NGP", period: "December 1-15, 2026" };
const polishBody = { context, bullets: [{ id: "0-0", section: "eFPS", text: "fixed login", children: [] }] };
const post = (body: string) => new Request("http://localhost/api/ar/x", { method: "POST", body });

beforeEach(() => {
  askGemini.mockReset();
});

describe("POST /api/ar/polish", () => {
  it("returns the polished bullets", async () => {
    askGemini.mockResolvedValue({ bullets: [{ id: "0-0", text: "Fixed the login error", children: [] }] });
    const response = await polishRoute.POST(post(JSON.stringify(polishBody)));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ bullets: [{ id: "0-0", text: "Fixed the login error", children: [] }] });
  });

  it("refuses a body over 50,000 characters", async () => {
    const response = await polishRoute.POST(post("x".repeat(50_001)));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: AI_MESSAGES.tooLarge });
    expect(askGemini).not.toHaveBeenCalled();
  });

  it("refuses broken JSON and a malformed body", async () => {
    for (const body of ["{nope", JSON.stringify({ context })]) {
      const response = await polishRoute.POST(post(body));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: AI_MESSAGES.badRequest });
    }
  });

  it("passes on the AI error status and message", async () => {
    askGemini.mockRejectedValue(new AiError(503, AI_MESSAGES.noKey));
    const response = await polishRoute.POST(post(JSON.stringify(polishBody)));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: AI_MESSAGES.noKey });
  });
});

describe("POST /api/ar/generate", () => {
  const body = {
    context: { ...context, intro: "Intro" },
    projects: ["NGP"],
    notes: [{ project: "NGP", text: "login fixes" }],
    turns: [],
    finish: false,
  };

  it("returns the next question", async () => {
    askGemini.mockResolvedValue({ kind: "question", question: "Ilang test cases?" });
    const response = await generateRoute.POST(post(JSON.stringify(body)));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ question: "Ilang test cases?" });
  });

  it("refuses a body over 50,000 characters", async () => {
    const response = await generateRoute.POST(post(JSON.stringify({ ...body, notes: [{ project: "NGP", text: "x".repeat(50_000) }] })));
    expect(response.status).toBe(413);
  });
});
