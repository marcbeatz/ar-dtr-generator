import { mergeSection } from "./arrange";
import type { Report } from "./report";

// Shapes and checks shared by the AI polish and generate routes and their
// dialogs. Nothing here talks to the AI; it decides what is sent and whether
// what came back is safe to put in the editor.

export const MAX_FOLLOWUPS = 5;
/** The most request text the AI routes accept; the browser checks first so notes can be trimmed. */
export const BODY_TEXT_LIMIT = 50_000;

export type AiContext = { position: string; project: string; period: string };
export type PolishBullet = { id: string; section: string; text: string; children: string[] };
export type PolishedBullet = { id: string; text: string; children: string[] };
export type PolishRequest = { context: AiContext; bullets: PolishBullet[] };
/** `answer: null` means the user skipped the question. */
export type Turn = { question: string; answer: string | null };
export type GenerateRequest = {
  context: AiContext & { intro: string };
  projects: string[];
  notes: { project: string; text: string }[];
  turns: Turn[];
  finish: boolean;
  /** A few existing bullet texts, so the draft matches the user's style. */
  style: string[];
};
export type DraftReport = { sections: { heading: string; bullets: { text: string; children: string[] }[] }[] };
export type GenerateResponse = { question: string } | { report: DraftReport };

/** Makes AI text printable by the PDF: plain punctuation, Latin-1 only, one line. */
export function cleanText(text: string): string {
  return text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/^[\s\-*•●○◦]+/, "")
    .replace(/[^\x00-\xFF]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.+$/, "");
}

export function bulletsForPolish(report: Report): PolishBullet[] {
  return report.sections.flatMap((section) =>
    section.bullets
      .filter((bullet) => bullet.text.trim())
      .map((bullet) => ({ id: bullet.id, section: section.heading, text: bullet.text, children: [...bullet.children] })),
  );
}

/** True when every sent bullet came back exactly once, nothing new was added, and none is blank. */
export function checkPolish(sent: PolishBullet[], returned: PolishedBullet[]): boolean {
  if (returned.length !== sent.length) return false;
  const expected = new Set(sent.map((bullet) => bullet.id));
  const seen = new Set<string>();
  for (const bullet of returned) {
    if (!expected.has(bullet.id) || seen.has(bullet.id) || !bullet.text.trim()) return false;
    seen.add(bullet.id);
  }
  return true;
}

/** Puts polished wording in by bullet id; headings, intro, images and order stay as they were. */
export function applyPolish(report: Report, polished: PolishedBullet[]): Report {
  const byId = new Map(polished.map((bullet) => [bullet.id, bullet]));
  return {
    intro: report.intro,
    sections: report.sections.map((section) => ({
      heading: section.heading,
      images: [...section.images],
      bullets: section.bullets.map((bullet) => {
        const next = byId.get(bullet.id);
        return {
          id: bullet.id,
          text: next ? cleanText(next.text) : bullet.text,
          children: next ? next.children.map(cleanText).filter(Boolean) : [...bullet.children],
          images: [...bullet.images],
        };
      }),
    })),
  };
}

export function draftToReport(draft: DraftReport, intro: string): Report {
  return {
    intro,
    sections: draft.sections.map((section, sectionIndex) => ({
      heading: section.heading,
      images: [],
      bullets: section.bullets.map((bullet, bulletIndex) => ({
        id: `${sectionIndex}-${bulletIndex}`,
        text: bullet.text,
        children: [...bullet.children],
        images: [],
      })),
    })),
  };
}

/** Puts a generated draft in the editor's report: "add" merges by heading and keeps every screenshot; "replace" keeps only the intro. */
export function applyDraft(current: Report, draft: Report, mode: "replace" | "add"): Report {
  if (mode === "replace") return { intro: current.intro, sections: draft.sections };
  return draft.sections.reduce((merged, section) => mergeSection(merged, section, "add"), current);
}

export function generateTooLong(request: GenerateRequest): boolean {
  return JSON.stringify(request).length > BODY_TEXT_LIMIT;
}

/** Compares headings the way a person would: ignoring case, dashes, spaces and symbols. */
export function headingKey(heading: string): string {
  return cleanText(heading).toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function splitProjects(input: string): string[] {
  const seen = new Set<string>();
  const projects: string[] = [];
  for (const part of input.split(/[,\n]/)) {
    const name = part.trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    projects.push(name);
  }
  return projects;
}

type Shape = Record<string, unknown>;
const isObject = (value: unknown): value is Shape => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText);
const hasTexts = (value: unknown, keys: string[]): value is Shape => isObject(value) && keys.every((key) => isText(value[key]));

const CONTEXT_KEYS = ["position", "project", "period"];

export function parsePolishRequest(body: unknown): PolishRequest | null {
  if (!isObject(body) || !hasTexts(body.context, CONTEXT_KEYS) || !Array.isArray(body.bullets)) return null;
  const valid = body.bullets.every((bullet) => hasTexts(bullet, ["id", "section", "text"]) && isTexts(bullet.children));
  if (!valid) return null;
  const context = body.context as AiContext;
  return {
    context: { position: context.position, project: context.project, period: context.period },
    bullets: (body.bullets as PolishBullet[]).map(({ id, section, text, children }) => ({ id, section, text, children })),
  };
}

export function parseGenerateRequest(body: unknown): GenerateRequest | null {
  if (!isObject(body) || !hasTexts(body.context, [...CONTEXT_KEYS, "intro"])) return null;
  const { projects, notes, turns, finish, style = [] } = body;
  if (!isTexts(projects) || !projects.length || !isTexts(style) || typeof finish !== "boolean") return null;
  if (!Array.isArray(notes) || !notes.every((note) => hasTexts(note, ["project", "text"]))) return null;
  const validTurns =
    Array.isArray(turns) && turns.every((turn) => isObject(turn) && isText(turn.question) && (turn.answer === null || isText(turn.answer)));
  if (!validTurns) return null;
  const context = body.context as GenerateRequest["context"];
  return {
    context: { position: context.position, project: context.project, period: context.period, intro: context.intro },
    projects,
    notes: (notes as GenerateRequest["notes"]).map(({ project, text }) => ({ project, text })),
    turns: (turns as Turn[]).map(({ question, answer }) => ({ question, answer })),
    finish,
    style,
  };
}
