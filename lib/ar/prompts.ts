import { MAX_FOLLOWUPS, type AiContext, type GenerateRequest, type PolishRequest } from "./ai";

// What the AI is told, and the JSON shapes it must answer in.

export const BANNED_WORDS = [
  "leverage",
  "seamless",
  "robust",
  "streamline",
  "utilize",
  "delve",
  "comprehensive",
  "cutting-edge",
  "ensure",
  "spearhead",
  "synergy",
  "in order to",
];

const texts = { type: "array", items: { type: "string" } };
const draftBullet = {
  type: "object",
  properties: { text: { type: "string" }, children: texts },
  required: ["text", "children"],
};
const draftSections = {
  type: "array",
  items: {
    type: "object",
    properties: { heading: { type: "string" }, bullets: { type: "array", items: draftBullet } },
    required: ["heading", "bullets"],
  },
};

export const POLISH_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    bullets: {
      type: "array",
      items: {
        type: "object",
        properties: { id: { type: "string" }, text: { type: "string" }, children: texts },
        required: ["id", "text", "children"],
      },
    },
  },
  required: ["bullets"],
};

export const STEP_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    kind: { type: "string", enum: ["question", "report"] },
    question: { type: "string" },
    sections: draftSections,
  },
  required: ["kind"],
};

export const REPORT_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: { sections: draftSections },
  required: ["sections"],
};

function aboutTheUser(context: AiContext) {
  return [
    `The writer works as ${context.position} on the ${context.project} project.`,
    `This report covers the cutoff period ${context.period}.`,
  ].join("\n");
}

const WRITING_RULES = [
  "Writing rules:",
  "- Write in English, past tense, in the plain style of a Philippine government accomplishment report.",
  '- Each bullet is a short action phrase, such as "Tested the ..." or "Coordinated with ...". No trailing periods.',
  "- Prefer specific nouns over adjectives: feature names, screens, modules, ticket ids, counts.",
  `- Never use these words or phrases: ${BANNED_WORDS.join(", ")}.`,
  "- No emoji, no markdown, no bold. Use plain ASCII punctuation only: straight quotes and plain hyphens.",
  "- Vary bullet length. Not every bullet needs sub-bullets. Sub-bullets go one level deep only.",
  "- You may add plausible, specific details that fit what the writer said and happened within the cutoff period.",
].join("\n");

export function polishPrompt(request: PolishRequest): string {
  const bullets = request.bullets
    .map((bullet) => {
      const children = bullet.children.map((child) => `    - ${child}`).join("\n");
      return [`[${bullet.id}] (section: ${bullet.section || "none"}) ${bullet.text}`, children].filter(Boolean).join("\n");
    })
    .join("\n");
  return [
    "You improve the wording of an accomplishment report written by a government IT employee.",
    aboutTheUser(request.context),
    "",
    "Rewrite each bullet below: fix the grammar, make it clear and readable, and make it more detailed.",
    "You may rewrite the sub-bullets under a bullet and add new sub-bullets with extra detail.",
    "Return every bullet with its exact id, once each. Never merge, split, drop, reorder or add main bullets.",
    "",
    WRITING_RULES,
    "",
    "Bullets (id in brackets):",
    bullets,
  ].join("\n");
}

export function generatePrompt(request: GenerateRequest, mustFinish: boolean): string {
  const notes = request.notes.map((note) => `Project "${note.project}":\n${note.text.trim() || "(no notes)"}`).join("\n\n");
  const turns = request.turns.length
    ? request.turns.map((turn, index) => `Q${index + 1}: ${turn.question}\nA${index + 1}: ${turn.answer?.trim() || "(skipped)"}`).join("\n")
    : "(none yet)";
  const style = request.style.length ? request.style.map((line) => `- ${line}`).join("\n") : "(none)";
  const left = MAX_FOLLOWUPS - request.turns.length;

  const task = mustFinish
    ? "Write the report now. Do not ask anything else."
    : [
        `If something important is missing, ask one follow-up question (kind "question"). You may ask at most ${left} more.`,
        "Ask in casual Filipino or Taglish, short and friendly. Ask about what the notes and answers leave out, in this order of priority:",
        "specific names (features, tickets, screens), then status (done, ongoing, for UAT, deployed), then counts (test cases, bugs), then meetings and coordination.",
        "Never ask something the notes or answers already cover.",
        'If you already have enough, write the report instead (kind "report").',
      ].join("\n");

  return [
    "You write an accomplishment report for a government IT employee from their notes and answers.",
    aboutTheUser(request.context),
    `The report opens with this line, which you do not write: "${request.context.intro}"`,
    "",
    task,
    "",
    "The report:",
    `- One section per project, with the heading exactly as written: ${request.projects.map((name) => `"${name}"`).join(", ")}.`,
    '- Meetings, trainings and coordination go in a final section named "MEETINGS".',
    "",
    WRITING_RULES,
    "",
    "Bullets the writer wrote before, to match their style:",
    style,
    "",
    "Notes per project:",
    notes,
    "",
    "Follow-up questions so far:",
    turns,
  ].join("\n");
}
