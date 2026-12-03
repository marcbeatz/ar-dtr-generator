export type Bullet = {
  text: string;
  children: string[];
};

export type Section = {
  heading: string;
  bullets: Bullet[];
};

export type Notes = {
  intro: string;
  sections: Section[];
};

function clean(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function isAllCaps(text: string): boolean {
  const letters = text.replace(/[^A-Za-z]/g, "");
  return letters.length >= 3 && text === text.toUpperCase() && text.length <= 36 && !/[.]/.test(text);
}

function isToken(text: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9.+_-]{0,24}$/.test(text);
}

export function isHeading(text: string): boolean {
  return isToken(text) || isAllCaps(text);
}

function bulletOf(line: string): { level: "parent" | "child"; text: string } | null {
  const indented = /^(\s{2,}|\t)/.test(line);
  const trimmed = line.trim();
  const childMark = trimmed.match(/^(?:○|o|◦)\s+(.+)$/);
  const parentMark = trimmed.match(/^(?:●|•|\*|-)\s+(.+)$/);
  if (indented && childMark) return { level: "child", text: clean(childMark[1]) };
  if (indented && parentMark) return { level: "child", text: clean(parentMark[1]) };
  if (indented) return { level: "child", text: clean(trimmed) };
  if (childMark) return { level: "child", text: clean(childMark[1]) };
  if (parentMark) return { level: "parent", text: clean(parentMark[1]) };
  return null;
}

export function formatNotes(raw: string): Notes {
  const lines = raw.replace(/\t/g, "  ").split(/\r?\n/);
  let intro = "";
  let introOpen = true;
  const sections: Section[] = [];
  let current: Section | null = null;

  const ensure = () => {
    if (!current) {
      current = { heading: "", bullets: [] };
      sections.push(current);
    }
    return current;
  };

  for (const line of lines) {
    if (!line.trim()) {
      if (introOpen && intro) introOpen = false;
      continue;
    }
    const plain = clean(line);
    const explicit = plain.match(/^#\s+(.+)$/);
    if (explicit) {
      introOpen = false;
      current = { heading: clean(explicit[1]), bullets: [] };
      sections.push(current);
      continue;
    }
    const marked = bulletOf(line);
    if (!marked && isHeading(plain)) {
      introOpen = false;
      current = { heading: plain, bullets: [] };
      sections.push(current);
      continue;
    }
    if (introOpen && !marked) {
      intro = clean(intro ? `${intro} ${plain}` : plain);
      continue;
    }
    introOpen = false;
    const section = ensure();
    if (marked?.level === "child" && section.bullets.length) {
      section.bullets[section.bullets.length - 1].children.push(marked.text);
      continue;
    }
    section.bullets.push({ text: marked?.text ?? plain, children: [] });
  }

  return {
    intro: clean(intro),
    sections: sections.filter((section) => section.heading || section.bullets.length),
  };
}

const GIT_NOISE = /^(commit\s+[0-9a-f]{7,40}\b.*|[0-9a-f]{7,40}|author:.*|date:.*|merge:.*|co-authored-by:.*|signed-off-by:.*)$/i;

function sentence(text: string): string {
  return clean(text.replace(/^(?:[-*•●○◦]\s+)/, "")).replace(/\.+$/, "");
}

// Commits pasted from notes: "subject, blank line, body" per commit. The subject
// becomes a bullet and each body line or sentence a sub-bullet, without trailing periods.
export function commitsToNotes(raw: string, heading: string): string {
  const blocks = raw
    .replace(/\t/g, "  ")
    .split(/\r?\n\s*\r?\n/)
    .map((block) =>
      block
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !GIT_NOISE.test(line)),
    );

  const lines: string[] = [];
  const title = clean(heading);
  if (title) lines.push(`# ${title}`);

  // A subject still waiting for its body: the next blank-line block is that body
  // when it reads like prose rather than another one-line subject.
  let awaitingBody = false;
  for (const block of blocks) {
    if (!block.length) continue;
    if (awaitingBody && looksLikeBody(block)) {
      pushBody(lines, block);
      awaitingBody = false;
      continue;
    }
    const [subject, ...body] = block;
    const text = sentence(subject);
    if (!text) continue;
    lines.push(`- ${text}`);
    pushBody(lines, body);
    awaitingBody = body.length === 0;
  }
  return lines.join("\n");
}

const SENTENCE_BREAK = /(?<=[.!?])\s+(?=[A-Z"(])/;

const BODY_OPENERS = new Set(
  "the this these that those it its a an now when if each every all only no previously before after so because without".split(" "),
);

// Subjects open with an imperative verb ("Require", "Mark"); bodies usually open
// with a noun or article ("Filers must…", "The tax rate…", "Name, TIN, and…").
function opensLikeBody(line: string): boolean {
  const first = line.split(/\s+/)[0] ?? "";
  const word = first.replace(/[^A-Za-z]/g, "").toLowerCase();
  if (BODY_OPENERS.has(word)) return true;
  if (first.endsWith(",")) return true;
  return /[^su]s$/.test(word);
}

function looksLikeBody(block: string[]): boolean {
  if (block.length > 1) return true;
  const [line] = block;
  return line.split(SENTENCE_BREAK).length > 1 || line.split(/\s+/).length > 14 || opensLikeBody(line);
}

function pushBody(lines: string[], body: string[]) {
  for (const line of body) {
    for (const part of line.split(SENTENCE_BREAK)) {
      const text = sentence(part);
      if (text) lines.push(`  - ${text}`);
    }
  }
}

function sameHeading(a: string, b: string) {
  return clean(a).toLowerCase() === clean(b).toLowerCase();
}

function withMarkers(notes: Notes): string {
  const parts: string[] = [];
  if (notes.intro) parts.push(notes.intro);
  for (const section of notes.sections) {
    const lines: string[] = [];
    if (section.heading) lines.push(`# ${section.heading}`);
    for (const bullet of section.bullets) {
      lines.push(`- ${bullet.text}`);
      for (const child of bullet.children) lines.push(`  - ${child}`);
    }
    if (lines.length) parts.push(lines.join("\n"));
  }
  return parts.join("\n\n");
}

// Puts pasted commits into the section headed by the project, keeping the intro
// and every other section (such as MEETINGS) as they are. "replace" swaps that
// section's bullets; "add" appends to them. Without a matching section, the new
// one goes before MEETINGS, or at the end.
export function mergeCommits(notes: string, commits: string, heading: string, mode: "replace" | "add"): string {
  const incoming = formatNotes(commitsToNotes(commits, heading)).sections[0];
  if (!incoming?.bullets.length) return notes;
  const current = formatNotes(notes);
  const sections = [...current.sections];
  const match = sections.findIndex((section) => sameHeading(section.heading, incoming.heading));
  if (match >= 0) {
    const kept = mode === "add" ? sections[match].bullets : [];
    sections[match] = { heading: sections[match].heading, bullets: [...kept, ...incoming.bullets] };
  } else {
    const meetings = sections.findIndex((section) => /^meetings?$/i.test(section.heading));
    sections.splice(meetings >= 0 ? meetings : sections.length, 0, incoming);
  }
  return withMarkers({ intro: current.intro, sections });
}

export function toNotes(intro: string, sections: Section[]): string {
  const parts: string[] = [];
  if (intro.trim()) parts.push(clean(intro));
  for (const section of sections) {
    const lines: string[] = [];
    if (section.heading.trim()) lines.push(section.heading.trim());
    for (const bullet of section.bullets) {
      if (!bullet.text.trim()) continue;
      lines.push(clean(bullet.text));
      for (const child of bullet.children) {
        if (child.trim()) lines.push(`  ${clean(child)}`);
      }
    }
    if (lines.length) parts.push(lines.join("\n"));
  }
  return parts.join("\n\n");
}
