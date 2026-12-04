import { BODY_TEXT_LIMIT } from "../ar/ai";
import { AI_MESSAGES, toAiError } from "./gemini";

// The shared body of the AI routes: size check, JSON parsing, validation, and
// turning failures into { error } with the right status.

export async function handleAi<T>(request: Request, parse: (body: unknown) => T | null, run: (input: T) => Promise<unknown>): Promise<Response> {
  const raw = await request.text();
  if (raw.length > BODY_TEXT_LIMIT) return Response.json({ error: AI_MESSAGES.tooLarge }, { status: 413 });
  let input: T | null = null;
  try {
    input = parse(JSON.parse(raw));
  } catch {
    input = null;
  }
  if (!input) return Response.json({ error: AI_MESSAGES.badRequest }, { status: 400 });
  try {
    return Response.json(await run(input));
  } catch (error) {
    const failure = toAiError(error);
    return Response.json({ error: failure.message }, { status: failure.status });
  }
}
