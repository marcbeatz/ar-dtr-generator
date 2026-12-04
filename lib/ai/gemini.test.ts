import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@google/genai";
import { AI_MESSAGES, AiError, askGemini, toAiError } from "./gemini";

describe("AI_MESSAGES", () => {
  it("uses the agreed wording", () => {
    expect(AI_MESSAGES).toEqual({
      noKey: "Wala pang AI key na naka-set.",
      busy: "Pagod na ang AI ngayon. Subukan ulit mamaya.",
      invalid: "Hindi nakabuo ng maayos na sagot ang AI. Subukan ulit.",
      failed: "Hindi maabot ang AI. Subukan ulit.",
      tooLarge: "Masyadong mahaba ang laman. Bawasan muna tapos subukan ulit.",
      badRequest: "Kulang ang ipinadala. I-refresh ang page at subukan ulit.",
    });
  });
});

describe("toAiError", () => {
  it("maps a Gemini rate limit to busy", () => {
    const error = toAiError(new ApiError({ message: "quota", status: 429 }));
    expect(error).toBeInstanceOf(AiError);
    expect(error.status).toBe(429);
    expect(error.message).toBe(AI_MESSAGES.busy);
  });

  it("maps an overloaded Gemini to busy", () => {
    const error = toAiError(new ApiError({ message: "high demand", status: 503 }));
    expect(error.status).toBe(503);
    expect(error.message).toBe(AI_MESSAGES.busy);
  });

  it("passes an AiError through", () => {
    const original = new AiError(503, AI_MESSAGES.noKey);
    expect(toAiError(original)).toBe(original);
  });

  it("maps anything else to failed", () => {
    const error = toAiError(new Error("boom"));
    expect(error.status).toBe(502);
    expect(error.message).toBe(AI_MESSAGES.failed);
  });
});

describe("askGemini", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("refuses without a key", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    await expect(askGemini("hi", { type: "object" })).rejects.toMatchObject({ status: 503, message: AI_MESSAGES.noKey });
  });
});
