import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, StandardFonts } from "pdf-lib";

const REGULAR = "/System/Library/Fonts/Supplemental/Times New Roman.ttf";
const BOLD = "/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf";
const ITALIC = "/System/Library/Fonts/Supplemental/Times New Roman Italic.ttf";
const ARIAL_BOLD = "/System/Library/Fonts/Supplemental/Arial Bold.ttf";
const ARIAL_ITALIC = "/System/Library/Fonts/Supplemental/Arial Italic.ttf";
const QUATTROCENTO_ITALIC = path.join(process.cwd(), "assets/fonts/QuattrocentoSans-Italic.ttf");
const QUATTROCENTO_BOLD_ITALIC = path.join(process.cwd(), "assets/fonts/QuattrocentoSans-BoldItalic.ttf");
const MONO = "/System/Library/Fonts/Supplemental/Courier New.ttf";
const INTER = path.join(process.cwd(), "assets/fonts/Inter-Regular.ttf");
const INTER_BOLD = path.join(process.cwd(), "assets/fonts/Inter-Bold.ttf");

export async function embedInter(pdf: PDFDocument, bold = false) {
  try {
    pdf.registerFontkit(fontkit);
    const bytes = await readFile(bold ? INTER_BOLD : INTER);
    return await pdf.embedFont(bytes, { subset: true });
  } catch {
    return pdf.embedFont(bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica);
  }
}

export async function embedMono(pdf: PDFDocument) {
  try {
    pdf.registerFontkit(fontkit);
    const bytes = await readFile(MONO);
    return await pdf.embedFont(bytes);
  } catch {
    return pdf.embedFont(StandardFonts.Courier);
  }
}

export type FontStyle = "regular" | "bold" | "italic";

async function embedFile(pdf: PDFDocument, file: string, fallback: StandardFonts) {
  try {
    pdf.registerFontkit(fontkit);
    return await pdf.embedFont(await readFile(file), { subset: true });
  } catch {
    return pdf.embedFont(fallback);
  }
}

// Times New Roman and Arial are the Mac's own copies. Where they are missing,
// as on the server, the PDF falls back to the built-in Times and Helvetica.
export function embedSerif(pdf: PDFDocument, style: FontStyle = "regular") {
  const file = { regular: REGULAR, bold: BOLD, italic: ITALIC }[style];
  const fallback = {
    regular: StandardFonts.TimesRoman,
    bold: StandardFonts.TimesRomanBold,
    italic: StandardFonts.TimesRomanItalic,
  }[style];
  return embedFile(pdf, file, fallback);
}

export function embedArial(pdf: PDFDocument, style: Exclude<FontStyle, "regular">) {
  return style === "bold"
    ? embedFile(pdf, ARIAL_BOLD, StandardFonts.HelveticaBold)
    : embedFile(pdf, ARIAL_ITALIC, StandardFonts.HelveticaOblique);
}

/** The DICT letterhead's footer face, shipped in assets/fonts. */
export function embedQuattrocento(pdf: PDFDocument, bold = false) {
  return bold
    ? embedFile(pdf, QUATTROCENTO_BOLD_ITALIC, StandardFonts.HelveticaBoldOblique)
    : embedFile(pdf, QUATTROCENTO_ITALIC, StandardFonts.HelveticaOblique);
}
