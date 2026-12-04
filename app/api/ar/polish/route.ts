import { askGemini } from "@/lib/ai/gemini";
import { handleAi } from "@/lib/ai/route";
import { parsePolishRequest } from "@/lib/ar/ai";
import { runPolish } from "@/lib/ar/ai-run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export function POST(request: Request) {
  return handleAi(request, parsePolishRequest, async (input) => ({ bullets: await runPolish(input, askGemini) }));
}
