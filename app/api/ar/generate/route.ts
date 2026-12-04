import { askGemini } from "@/lib/ai/gemini";
import { handleAi } from "@/lib/ai/route";
import { parseGenerateRequest } from "@/lib/ar/ai";
import { runGenerate } from "@/lib/ar/ai-run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export function POST(request: Request) {
  return handleAi(request, parseGenerateRequest, (input) => runGenerate(input, askGemini));
}
