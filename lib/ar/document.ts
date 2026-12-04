import type { JSONContent } from "@tiptap/core";
import type { Report, ReportBullet, ReportSection } from "./report";

// The editor allows level-2 headings, paragraphs, two-level bullet lists and
// block images. This maps that content to the report the PDF draws, and back.

function textOf(node: JSONContent | undefined): string {
  if (!node) return "";
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return " ";
  return (node.content ?? []).map(textOf).join("");
}

function imageId(node: JSONContent): string | null {
  const id = node.attrs?.id;
  return typeof id === "string" && id ? id : null;
}

// Every list item below the top level becomes a child, so deeper nesting
// pasted from elsewhere is flattened rather than lost.
function collectItem(item: JSONContent, bullet: ReportBullet, depth: number) {
  let first = true;
  for (const node of item.content ?? []) {
    if (node.type === "paragraph" || node.type === "heading") {
      const value = textOf(node);
      if (first && depth === 0) bullet.text = value;
      else if (value) bullet.children.push(value);
      first = false;
    } else if (node.type === "image") {
      const id = imageId(node);
      if (id) bullet.images.push(id);
    } else if (node.type === "bulletList" || node.type === "orderedList") {
      for (const child of node.content ?? []) collectItem(child, bullet, depth + 1);
    }
  }
}

export function docToReport(doc: JSONContent): Report {
  let intro = "";
  const sections: ReportSection[] = [];
  let current: ReportSection | null = null;

  const section = () => {
    if (!current) {
      current = { heading: "", images: [], bullets: [] };
      sections.push(current);
    }
    return current;
  };
  const addBullet = (target: ReportSection): ReportBullet => {
    const bullet: ReportBullet = { id: "", text: "", children: [], images: [] };
    target.bullets.push(bullet);
    return bullet;
  };

  for (const node of doc.content ?? []) {
    if (node.type === "heading") {
      current = { heading: textOf(node), images: [], bullets: [] };
      sections.push(current);
    } else if (node.type === "paragraph") {
      const value = textOf(node);
      if (!current) {
        if (value.trim()) intro = intro ? `${intro} ${value}` : value;
      } else if (value.trim()) {
        addBullet(current).text = value;
      }
    } else if (node.type === "bulletList" || node.type === "orderedList") {
      const target = section();
      for (const item of node.content ?? []) collectItem(item, addBullet(target), 0);
    } else if (node.type === "image") {
      const id = imageId(node);
      if (!id) continue;
      const target = section();
      const last = target.bullets[target.bullets.length - 1];
      if (last) last.images.push(id);
      else target.images.push(id);
    }
  }

  sections.forEach((entry, sectionIndex) =>
    entry.bullets.forEach((bullet, bulletIndex) => {
      bullet.id = `${sectionIndex}-${bulletIndex}`;
    }),
  );
  return { intro, sections };
}

const textNode = (value: string): JSONContent[] => (value ? [{ type: "text", text: value }] : []);
const paragraphNode = (value: string): JSONContent => ({ type: "paragraph", content: textNode(value) });
const imageNode = (id: string): JSONContent => ({ type: "image", attrs: { id } });

export function reportToDoc(report: Report): JSONContent {
  const content: JSONContent[] = [];
  if (report.intro) content.push(paragraphNode(report.intro));
  for (const section of report.sections) {
    if (section.heading || content.length) {
      content.push({ type: "heading", attrs: { level: 2 }, content: textNode(section.heading) });
    }
    content.push(...section.images.map(imageNode));
    if (!section.bullets.length) continue;
    content.push({
      type: "bulletList",
      content: section.bullets.map((bullet) => ({
        type: "listItem",
        content: [
          paragraphNode(bullet.text),
          ...(bullet.children.length
            ? [{ type: "bulletList", content: bullet.children.map((child) => ({ type: "listItem", content: [paragraphNode(child)] })) }]
            : []),
          ...bullet.images.map(imageNode),
        ],
      })),
    });
  }
  if (!content.length) content.push(paragraphNode(""));
  return { type: "doc", content };
}

function mapImages(node: JSONContent, change: (attrs: Record<string, unknown>) => Record<string, unknown>): JSONContent {
  const next: JSONContent = { ...node };
  if (node.type === "image" && node.attrs) next.attrs = change({ ...node.attrs });
  if (node.content) next.content = node.content.map((child) => mapImages(child, change));
  return next;
}

export function dehydrate(doc: JSONContent): JSONContent {
  return mapImages(doc, (attrs) => {
    delete attrs.src;
    return attrs;
  });
}

export function hydrate(doc: JSONContent, urlFor: (id: string) => string | undefined): JSONContent {
  return mapImages(doc, (attrs) => {
    const url = typeof attrs.id === "string" ? urlFor(attrs.id) : undefined;
    return url ? { ...attrs, src: url } : attrs;
  });
}

export function imageIds(doc: JSONContent): string[] {
  const ids: string[] = [];
  const walk = (node: JSONContent) => {
    if (node.type === "image") {
      const id = imageId(node);
      if (id) ids.push(id);
    }
    node.content?.forEach(walk);
  };
  walk(doc);
  return ids;
}
