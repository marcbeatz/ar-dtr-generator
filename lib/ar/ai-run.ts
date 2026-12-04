import { AI_MESSAGES, AiError, type AskJson } from "../ai/gemini";
import { checkPolish, cleanText, MAX_FOLLOWUPS, type DraftReport, type GenerateRequest, type GenerateResponse, type PolishedBullet, type PolishRequest } from "./ai";
import { generatePrompt, polishPrompt, POLISH_SCHEMA, REPORT_SCHEMA, STEP_SCHEMA } from "./prompts";

// Asks the AI, checks what came back, and asks once more if it is unusable.

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");

async function twice<T>(attempt: () => Promise<T | null>): Promise<T> {
  for (let round = 0; round < 2; round += 1) {
    const result = await attempt();
    if (result !== null) return result;
  }
  throw new AiError(502, AI_MESSAGES.invalid);
}

function readPolished(answer: unknown): PolishedBullet[] | null {
  if (!isObject(answer) || !Array.isArray(answer.bullets)) return null;
  const bullets: PolishedBullet[] = [];
  for (const item of answer.bullets) {
    if (!isObject(item) || typeof item.id !== "string" || typeof item.text !== "string" || !isTexts(item.children)) return null;
    bullets.push({ id: item.id, text: cleanText(item.text), children: item.children.map(cleanText).filter(Boolean) });
  }
  return bullets;
}

export async function runPolish(request: PolishRequest, ask: AskJson): Promise<PolishedBullet[]> {
  const prompt = polishPrompt(request);
  return twice(async () => {
    const bullets = readPolished(await ask(prompt, POLISH_SCHEMA));
    return bullets && checkPolish(request.bullets, bullets) ? bullets : null;
  });
}

/** A usable draft: every section and bullet cleaned, headings matched to the projects as typed, at least one bullet. */
function readDraft(sections: unknown, projects: string[]): DraftReport | null {
  if (!Array.isArray(sections)) return null;
  const typed = new Map(projects.map((name) => [name.trim().toLowerCase(), name]));
  const draft: DraftReport = { sections: [] };
  for (const section of sections) {
    if (!isObject(section) || typeof section.heading !== "string" || !Array.isArray(section.bullets)) return null;
    const heading = section.heading.trim();
    const bullets: DraftReport["sections"][number]["bullets"] = [];
    for (const bullet of section.bullets) {
      if (!isObject(bullet) || typeof bullet.text !== "string" || !isTexts(bullet.children)) return null;
      const text = cleanText(bullet.text);
      if (text) bullets.push({ text, children: bullet.children.map(cleanText).filter(Boolean) });
    }
    if (bullets.length) draft.sections.push({ heading: typed.get(heading.toLowerCase()) ?? heading, bullets });
  }
  return draft.sections.length ? draft : null;
}

export async function runGenerate(request: GenerateRequest, ask: AskJson): Promise<GenerateResponse> {
  const mustFinish = request.finish || request.turns.length >= MAX_FOLLOWUPS;
  const prompt = generatePrompt(request, mustFinish);
  return twice<GenerateResponse>(async () => {
    const answer = await ask(prompt, mustFinish ? REPORT_SCHEMA : STEP_SCHEMA);
    if (!isObject(answer)) return null;
    if (!mustFinish && answer.kind === "question") {
      const question = typeof answer.question === "string" ? answer.question.trim() : "";
      return question ? { question } : null;
    }
    const report = readDraft(answer.sections, request.projects);
    return report ? { report } : null;
  });
}
