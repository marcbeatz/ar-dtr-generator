import { ApiError, GoogleGenAI } from "@google/genai";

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

/** Google's alias for its newest Flash model. Set GEMINI_MODEL to pin one. */
export const DEFAULT_MODEL = "gemini-flash-latest";

export function toAiError(error: unknown): AiError {
  if (error instanceof AiError) return error;
  if (error instanceof ApiError && error.status === 429) return new AiError(429, AI_MESSAGES.busy);
  return new AiError(502, AI_MESSAGES.failed);
}

export const askGemini: AskJson = async (prompt, schema) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new AiError(503, AI_MESSAGES.noKey);
  let text: string | undefined;
  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL || DEFAULT_MODEL,
      contents: prompt,
      config: { responseMimeType: "application/json", responseJsonSchema: schema },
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
