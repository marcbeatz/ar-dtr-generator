import { ApiError, GoogleGenAI, ThinkingLevel } from "@google/genai";

// The only file that talks to Gemini. Swapping AI providers means changing
// this file and nothing else.

/** Sends a prompt and returns the JSON the model wrote, shaped by the schema. */
export type AskJson = (prompt: string, schema: Record<string, unknown>) => Promise<unknown>;

export class AiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "AiError";
  }
}

export const AI_MESSAGES = {
  noKey: "Wala pang AI key na naka-set.",
  busy: "Pagod na ang AI ngayon. Subukan ulit mamaya.",
  invalid: "Hindi nakabuo ng maayos na sagot ang AI. Subukan ulit.",
  failed: "Hindi maabot ang AI. Subukan ulit.",
  tooLarge: "Masyadong mahaba ang laman. Bawasan muna tapos subukan ulit.",
  badRequest: "Kulang ang ipinadala. I-refresh ang page at subukan ulit.",
};

/**
 * A stable Flash model. Measured December 2026: with low thinking it answers a
 * follow-up in about 4 s and polishes 12 bullets in about 12 s, while the
 * "gemini-flash-latest" alias was often overloaded. Set GEMINI_MODEL to change it.
 */
export const DEFAULT_MODEL = "gemini-3.6-flash";

export function toAiError(error: unknown): AiError {
  if (error instanceof AiError) return error;
  // Out of quota (429) or overloaded (503): both pass if the user waits.
  if (error instanceof ApiError && (error.status === 429 || error.status === 503)) return new AiError(error.status, AI_MESSAGES.busy);
  return new AiError(502, AI_MESSAGES.failed);
}

// The SDK's defaults (5 attempts, backoff up to 60 s) outlast the route's 60 s
// limit. One 45 s attempt fits a long AR; when Gemini is busy the user is told
// at once and can try again.
const HTTP_OPTIONS = { timeout: 45_000, retryOptions: { attempts: 1 } };

export const askGemini: AskJson = async (prompt, schema) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new AiError(503, AI_MESSAGES.noKey);
  let text: string | undefined;
  try {
    const ai = new GoogleGenAI({ apiKey, httpOptions: HTTP_OPTIONS });
    const response = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL || DEFAULT_MODEL,
      contents: prompt,
      // Low thinking keeps answers fast; the writing rules carry the quality.
      config: { responseMimeType: "application/json", responseJsonSchema: schema, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
    });
    text = response.text;
  } catch (error) {
    throw toAiError(error);
  }
  try {
    return JSON.parse(text ?? "");
  } catch {
    throw new AiError(502, AI_MESSAGES.invalid);
  }
};
