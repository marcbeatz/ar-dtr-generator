import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { embedArial, embedQuattrocento, embedSerif } from "../fonts";
import type { Letterhead } from "./letterhead";
import { loadTemplate } from "./template";
import { plain } from "./text";

export type ArPdfInput = {
  name: string;
  position: string;
  project: string;
  bureau: string;
  period: string;
  intro: string;
  sections: {
    heading: string;
    images: Buffer[];
    bullets: { text: string; children: string[]; images: Buffer[] }[];
  }[];
  submittedName: string;
  submittedTitle: string;
  approvedName: string;
  approvedTitle: string;
};

type TextKind = "intro" | "heading" | "parent" | "child";

type Block =
  | { kind: TextKind; lines: string[]; keepWithNext: boolean }
  | { kind: "image"; image: PDFImage; x: number; width: number; height: number; keepWithNext: boolean };

type Fonts = {
  regular: PDFFont;
  bold: PDFFont;
  italic: PDFFont;
  arialBold: PDFFont;
  arialItalic: PDFFont;
  footer: PDFFont;
  footerBold: PDFFont;
};

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const INK = rgb(0, 0, 0);
const FOOTER_BLUE = rgb(47 / 255, 84 / 255, 150 / 255);

// Every number below is in points from the top of the page, measured from
// the Google Docs AR this layout copies.
const BOX_LEFT = 50.5;
const BOX_RIGHT = 558.5;
const RULE = 1;
const DIVIDER = 276.5;
const FIRST_TOP = 167.5;
const NEXT_TOP = 152.5;
const PAGE_BOTTOM = 700.5;
const LAST_BOTTOM = 692.5;
const SIGNATURE_HEIGHT = 83;
const CELL_PAD = 5;
const LEFT_TEXT = 56.3;
const RIGHT_TEXT = 282.8;
const BODY_LEFT = 55.5;
const BODY_RIGHT = BOX_RIGHT - CELL_PAD;
const BULLET = 69;
const BULLET_TEXT = 87;
const CHILD_BULLET = 105;
const CHILD_TEXT = 123;
const LINE = 12.7;
const DESCENT = 3;
const IMAGE_MAX = 161;
const META_BOTTOM = 262.5;

const SIZE: Record<TextKind, number> = { intro: 12, heading: 11, parent: 11, child: 11 };
const INDENT: Record<TextKind, number> = { intro: BODY_LEFT, heading: BODY_LEFT, parent: BULLET_TEXT, child: CHILD_TEXT };

export async function buildArPdf(input: ArPdfInput, letterhead?: Letterhead) {
  const frame = letterhead ?? (await loadTemplate());
  const pdf = await PDFDocument.create();
  const fonts: Fonts = {
    regular: await embedSerif(pdf),
    bold: await embedSerif(pdf, "bold"),
    italic: await embedSerif(pdf, "italic"),
    arialBold: await embedArial(pdf, "bold"),
    arialItalic: await embedArial(pdf, "italic"),
    footer: await embedQuattrocento(pdf),
    footerBold: await embedQuattrocento(pdf, true),
  };
  const headerImage = await pdf.embedPng(frame.header);
  const footerImage = await pdf.embedPng(frame.footer);
  const pages = paginate(await measure(pdf, input, fonts));

  pages.forEach((units, index) => {
    const first = index === 0;
    const last = index === pages.length - 1;
    const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    page.drawImage(headerImage, { x: 0, y: PAGE_HEIGHT - frame.headerHeight, width: PAGE_WIDTH, height: frame.headerHeight });
    page.drawImage(footerImage, { x: 0, y: 0, width: PAGE_WIDTH, height: frame.footerHeight });
    drawPageNumber(page, fonts, index + 1, pages.length);

    const top = first ? FIRST_TOP : NEXT_TOP;
    const bottom = last ? LAST_BOTTOM : PAGE_BOTTOM;
    page.drawRectangle({
      x: BOX_LEFT,
      y: PAGE_HEIGHT - bottom,
      width: BOX_RIGHT - BOX_LEFT,
      height: bottom - top,
      borderColor: INK,
      borderWidth: RULE,
    });
    if (first) drawMeta(page, fonts, input);
    layout(units.flat(), first).forEach(({ block, y }) => drawBlock(page, fonts, block, y));
    if (last) drawSignature(page, fonts, input);
  });

  return Buffer.from(await pdf.save());
}

async function measure(pdf: PDFDocument, input: ArPdfInput, fonts: Fonts) {
  const blocks: Block[] = [];
  const pushText = (kind: TextKind, text: string) => {
    const value = plain(text);
    if (!value) return;
    const font = kind === "intro" || kind === "heading" ? fonts.bold : fonts.regular;
    const lines = wrap(value, font, SIZE[kind], BODY_RIGHT - INDENT[kind]);
    blocks.push({ kind, lines, keepWithNext: kind === "intro" || kind === "heading" });
  };
  // Each image is embedded once here and drawn from the block, so the PDF
  // carries one copy of it.
  const pushImage = async (bytes: Buffer, x: number) => {
    const image = bytes[0] === 0xff ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes);
    const scale = Math.min(IMAGE_MAX / image.width, IMAGE_MAX / image.height, 1);
    // A line followed by its picture moves to the next page with it.
    const previous = blocks[blocks.length - 1];
    if (previous && previous.kind !== "image") previous.keepWithNext = true;
    blocks.push({ kind: "image", image, x, width: image.width * scale, height: image.height * scale, keepWithNext: false });
  };
  pushText("intro", input.intro);
  for (const section of input.sections) {
    pushText("heading", section.heading);
    for (const image of section.images) await pushImage(image, BODY_LEFT + 1.5);
    for (const bullet of section.bullets) {
      pushText("parent", bullet.text);
      for (const child of bullet.children) pushText("child", child);
      for (const image of bullet.images) await pushImage(image, BULLET_TEXT + 1.5);
    }
  }
  return blocks;
}

/**
 * Space from the previous block to this one: from a baseline or an image's
 * bottom edge to the next baseline or image top, as Google Docs spaces the
 * template with its blank lines.
 */
function gap(previous: Block | null, next: Block, first: boolean) {
  const image = next.kind === "image";
  if (!previous) {
    if (!first) return image ? CELL_PAD : 11.2;
    return image ? 14 : next.kind === "intro" ? 24 : 23.1;
  }
  if (previous.kind === "image") return image ? 16 : 25;
  if (image) return previous.kind === "intro" || previous.kind === "heading" ? 16.1 : 4.1;
  if (previous.kind === "intro") return next.kind === "heading" ? 26.9 : 25.4;
  if (previous.kind === "heading") return next.kind === "heading" ? 2 * LINE : 24.7;
  return next.kind === "heading" || next.kind === "intro" ? 2 * LINE : LINE;
}

/** Where each block starts: its first baseline, or its top edge for an image. */
function layout(blocks: Block[], first: boolean) {
  let cursor = first ? META_BOTTOM : NEXT_TOP;
  let previous: Block | null = null;
  return blocks.map((block) => {
    const y = cursor + gap(previous, block, first);
    cursor = block.kind === "image" ? y + block.height : y + (block.lines.length - 1) * LINE;
    previous = block;
    return { block, y };
  });
}

function contentBottom(blocks: Block[], first: boolean) {
  const placed = layout(blocks, first);
  const end = placed[placed.length - 1];
  if (!end) return first ? META_BOTTOM : NEXT_TOP;
  const { block, y } = end;
  return block.kind === "image" ? y + block.height : y + (block.lines.length - 1) * LINE + DESCENT;
}

/** Splits blocks into pages of units, where a unit holds blocks that stay together. */
function paginate(blocks: Block[]) {
  const units: Block[][] = [];
  let open: Block[] = [];
  for (const block of blocks) {
    open.push(block);
    if (!block.keepWithNext) {
      units.push(open);
      open = [];
    }
  }
  if (open.length) units.push(open);

  const fits = (page: Block[][], index: number, limit: number) => contentBottom(page.flat(), index === 0) <= limit;
  const pageLimit = PAGE_BOTTOM - CELL_PAD;
  const signatureLimit = LAST_BOTTOM - SIGNATURE_HEIGHT - CELL_PAD;

  const pages: Block[][][] = [[]];
  for (const unit of units) {
    const page = pages[pages.length - 1];
    if (page.length && !fits([...page, unit], pages.length - 1, pageLimit)) pages.push([unit]);
    else page.push(unit);
  }

  // The signature row closes the last page, so trailing units move to a new
  // page until it fits.
  for (;;) {
    const index = pages.length - 1;
    const page = pages[index];
    if (fits(page, index, signatureLimit)) break;
    const moved: Block[][] = [];
    while (page.length > 1 && !fits(page, index, signatureLimit)) moved.unshift(page.pop()!);
    pages.push(moved);
  }
  return pages;
}

function drawMeta(page: PDFPage, fonts: Fonts, input: ArPdfInput) {
  const center = (BOX_LEFT + BOX_RIGHT) / 2;
  const centered = (text: string, font: PDFFont, size: number, baseline: number) =>
    text && draw(page, text, center - font.widthOfTextAtSize(text, size) / 2, baseline, font, size);
  centered("MONTHLY ACCOMPLISHMENT REPORT", fonts.bold, 11.5, 184.3);
  centered(plain(input.period), fonts.bold, 12, 198);

  for (const y of [206.5, 234.5, META_BOTTOM]) hline(page, y);
  vline(page, DIVIDER, 206.5, META_BOTTOM);

  // The template prints the whole NAME cell in bold.
  field(page, "NAME:", plain(input.name), LEFT_TEXT, 224.7, fonts.bold, fonts.bold);
  field(page, "POSITION/SG:", plain(input.position), RIGHT_TEXT, 224.7, fonts.bold, fonts.regular);
  field(page, "PROJECT:", plain(input.project), LEFT_TEXT, 253.5, fonts.bold, fonts.regular);
  field(page, "BUREAU:", plain(input.bureau), RIGHT_TEXT, 253.5, fonts.bold, fonts.regular);
}

function drawBlock(page: PDFPage, fonts: Fonts, block: Block, y: number) {
  if (block.kind === "image") {
    page.drawImage(block.image, { x: block.x, y: PAGE_HEIGHT - y - block.height, width: block.width, height: block.height });
    return;
  }
  const size = SIZE[block.kind];
  const font = block.kind === "intro" || block.kind === "heading" ? fonts.bold : fonts.regular;
  if (block.kind === "parent") bullet(page, BULLET, y, true);
  if (block.kind === "child") bullet(page, CHILD_BULLET, y, false);
  block.lines.forEach((line, index) => draw(page, line, INDENT[block.kind], y + index * LINE, font, size));
}

/** Draws the ● and ○ of an 11pt Arial list, as circles so any font works. */
function bullet(page: PDFPage, x: number, baseline: number, filled: boolean) {
  const center = { x: x + 3.3, y: PAGE_HEIGHT - baseline + 3.1 };
  if (filled) page.drawCircle({ ...center, size: 2.45, color: INK });
  else page.drawCircle({ ...center, size: 2.2, borderWidth: 0.5, borderColor: INK });
}

function drawSignature(page: PDFPage, fonts: Fonts, input: ArPdfInput) {
  const top = LAST_BOTTOM - SIGNATURE_HEIGHT;
  hline(page, top);
  vline(page, DIVIDER, top, LAST_BOTTOM);
  draw(page, "SUBMITTED BY:", LEFT_TEXT, top + 11.4, fonts.regular, 11.5);
  draw(page, plain(input.submittedName).toUpperCase(), LEFT_TEXT, top + 65.1, fonts.bold, 11.5);
  draw(page, plain(input.submittedTitle), LEFT_TEXT, top + 79.7, fonts.italic, 11.5);
  draw(page, "APPROVED BY:", RIGHT_TEXT, top + 11.4, fonts.regular, 11.5);
  draw(page, plain(input.approvedName).toUpperCase(), RIGHT_TEXT, top + 63.5, fonts.arialBold, 11);
  draw(page, plain(input.approvedTitle), RIGHT_TEXT, top + 77.4, fonts.arialItalic, 11);
}

function drawPageNumber(page: PDFPage, fonts: Fonts, number: number, total: number) {
  let x = 423;
  for (const [text, font] of [
    ["Monthly AR | Page ", fonts.footer],
    [String(number), fonts.footerBold],
    [" of ", fonts.footer],
    [String(total), fonts.footerBold],
  ] as const) {
    page.drawText(text, { x, y: PAGE_HEIGHT - 752.1, size: 8, font, color: FOOTER_BLUE });
    x += font.widthOfTextAtSize(text, 8);
  }
}

function field(page: PDFPage, label: string, value: string, x: number, baseline: number, labelFont: PDFFont, valueFont: PDFFont) {
  draw(page, label, x, baseline, labelFont, 11.5);
  if (value) draw(page, value, x + labelFont.widthOfTextAtSize(`${label} `, 11.5), baseline, valueFont, 11.5);
}

function draw(page: PDFPage, text: string, x: number, baseline: number, font: PDFFont, size: number) {
  if (text) page.drawText(text, { x, y: PAGE_HEIGHT - baseline, size, font, color: INK });
}

function hline(page: PDFPage, y: number) {
  page.drawLine({ start: { x: BOX_LEFT, y: PAGE_HEIGHT - y }, end: { x: BOX_RIGHT, y: PAGE_HEIGHT - y }, thickness: RULE, color: INK });
}

function vline(page: PDFPage, x: number, top: number, bottom: number) {
  page.drawLine({ start: { x, y: PAGE_HEIGHT - top }, end: { x, y: PAGE_HEIGHT - bottom }, thickness: RULE, color: INK });
}

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= width) current = next;
    else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}
