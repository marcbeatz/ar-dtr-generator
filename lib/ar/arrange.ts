import { commitsToNotes, formatNotes } from "./format";
import type { Report, ReportBullet, ReportSection } from "./report";
import { unprintable } from "./text";

const MEETINGS = /^meetings?$/i;

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();
const line = (text: string) => tidy(text).replace(/\.+$/, "");

// Tidies the report without changing the user's words: whitespace, trailing
// periods, empty or repeated bullets, and MEETINGS kept last.
export function arrangeReport(report: Report, defaults: { intro: string }): { report: Report; warnings: string[] } {
  const warnings: string[] = [];
  const check = (text: string) => {
    const chars = unprintable(text);
    if (!chars.length) return;
    const sample = text.length > 40 ? `${text.slice(0, 40)}…` : text;
    warnings.push(`Hindi kayang i-print ang ${chars.join(" ")} sa "${sample}", kaya tatanggalin na lang sila. Sorry na.`);
  };

  const intro = tidy(report.intro) || tidy(defaults.intro);
  check(intro);

  const sections: ReportSection[] = [];
  for (const source of report.sections) {
    const heading = tidy(source.heading);
    check(heading);
    const images = [...source.images];
    const bullets: ReportBullet[] = [];
    for (const raw of source.bullets) {
      const text = line(raw.text);
      const children = raw.children.map(line).filter(Boolean);
      const previous = bullets[bullets.length - 1];
      if (!text) {
        if (previous) previous.images.push(...raw.images);
        else images.push(...raw.images);
        continue;
      }
      const twin = bullets.find((entry) => entry.text.toLowerCase() === text.toLowerCase());
      if (twin) {
        twin.children.push(...children);
        twin.images.push(...raw.images);
        children.forEach(check);
        continue;
      }
      check(text);
      children.forEach(check);
      bullets.push({ id: raw.id, text, children, images: [...raw.images] });
    }
    if (bullets.length || images.length) sections.push({ heading, images, bullets });
  }

  const ordered = [...sections.filter((entry) => !MEETINGS.test(entry.heading)), ...sections.filter((entry) => MEETINGS.test(entry.heading))];
  return { report: { intro, sections: ordered }, warnings };
}

export function isEmptyReport(report: Report): boolean {
  return !report.sections.some((entry) => entry.bullets.some((item) => item.text.trim()));
}

export function sectionFromCommits(commits: string, heading: string): ReportSection {
  const parsed = formatNotes(commitsToNotes(commits, heading)).sections[0];
  return {
    heading: parsed?.heading ?? heading.trim(),
    images: [],
    bullets: (parsed?.bullets ?? []).map((item, index) => ({ id: `new-${index}`, text: item.text, children: item.children, images: [] })),
  };
}

// Puts a section into the report: "replace" swaps the bullets of the section
// with the same heading, "add" appends to them. A new section goes before
// MEETINGS, or at the end.
export function mergeSection(report: Report, incoming: ReportSection, mode: "replace" | "add"): Report {
  const key = tidy(incoming.heading).toLowerCase();
  const sections = report.sections.map((entry) => ({ ...entry, images: [...entry.images], bullets: [...entry.bullets] }));
  const match = sections.findIndex((entry) => tidy(entry.heading).toLowerCase() === key);
  if (match >= 0) {
    const kept = mode === "add" ? sections[match].bullets : [];
    sections[match] = { ...sections[match], bullets: [...kept, ...incoming.bullets] };
  } else {
    const meetings = sections.findIndex((entry) => MEETINGS.test(tidy(entry.heading)));
    sections.splice(meetings >= 0 ? meetings : sections.length, 0, incoming);
  }
  return { ...report, sections };
}
