import path from "node:path";
import { createCanvas, GlobalFonts, loadImage, type Canvas, type SKRSContext2D } from "@napi-rs/canvas";
import {
  LineJoinStyle,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFRef,
  TextRenderingMode,
  decodePDFRawStream,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setLineJoin,
  setLineWidth,
  setStrokingColor,
  setTextRenderingMode,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import { embedInter } from "../fonts";
import { inkExtent } from "./style";

/** RGB, 0-1. */
export type Color = [number, number, number];

/**
 * How printed text looks beyond its font and size: `weight` thickens (or thins)
 * every stroke by that many ems on each side; `blur` softens its edges by a
 * Gaussian of that many located pixels, as a scan or a re-saved JPEG does.
 */
export type Look = { weight: number; blur: number };

const PLAIN: Look = { weight: 0, blur: 0 };

/** Drawing in the coordinates of the located page canvas, in its pixels. */
export interface Surface {
  rect(x0: number, y0: number, x1: number, y1: number, color: Color): void;
  /** Repeats the vertical rule at `x`, sampled from `fromY`, between `y0` and `y1`. */
  rule(x: number, y0: number, y1: number, fromY: number): void;
  /** Draws `text` centred on `cx`, sitting on `baseline`, matching `look` as far as the surface can. */
  text(text: string, cx: number, baseline: number, size: number, bold: boolean, color: Color, look?: Look): void;
  width(text: string, size: number, bold: boolean): number;
  finish(): Promise<void>;
}

const FAMILY = "DTR Inter";
const FAMILY_BOLD = "DTR Inter Bold";
let registered = false;

function registerFonts() {
  if (registered) return;
  GlobalFonts.registerFromPath(path.join(process.cwd(), "assets/fonts/Inter-Regular.ttf"), FAMILY);
  GlobalFonts.registerFromPath(path.join(process.cwd(), "assets/fonts/Inter-Bold.ttf"), FAMILY_BOLD);
  registered = true;
}

/** Inter's cap height and figure height, in ems. */
const CAP_HEIGHT = 1490 / 2048;

/**
 * Draws like a browser rasteriser with vertical hinting: overshoots are pulled
 * in so the ink sits exactly on a pixel-aligned baseline and spans a whole
 * number of pixels for the cap height, giving crisp tops and bottoms.
 */
function fillHinted(context: SKRSContext2D, text: string, x: number, baseline: number, size: number, bold: boolean, look: Look = PLAIN) {
  const { weight, blur } = look;
  const { a, d, e, f } = context.getTransform();
  const px = size * d;
  const extent = inkExtent(text, bold);
  const ink = (extent.top - extent.bottom) * px;
  const descends = extent.bottom < -0.05;
  const stretch = ink > 0 && !descends ? Math.max(1, Math.round(px * CAP_HEIGHT)) / ink : 1;
  const deviceX = x * a + e;
  const deviceBaseline = Math.round(baseline * d + f);

  // Skia's own hinting rounds Inter's cap height to the wrong row count, so
  // draw large (where hinting is negligible) and let the downscale antialias.
  const zoom = 8;
  const font = `${px * zoom}px "${bold ? FAMILY_BOLD : FAMILY}"`;
  const spread = Math.ceil(Math.abs(weight) * px + blur * 3);
  const left = Math.floor(deviceX) - 2 - spread;
  const top = deviceBaseline - Math.ceil(px * 1.2) - spread;
  const bottom = deviceBaseline + Math.ceil(px * 0.4) + spread;
  context.font = font;
  const right = Math.ceil(deviceX + context.measureText(text).width / zoom) + 2 + spread;
  const big = createCanvas((right - left) * zoom, (bottom - top) * zoom);
  const pen = big.getContext("2d");
  pen.fillStyle = context.fillStyle;
  const place = (target: SKRSContext2D) => {
    target.font = font;
    target.translate((deviceX - left) * zoom, (deviceBaseline - top) * zoom + (descends ? 0 : extent.bottom * px * stretch * zoom));
    target.scale(1, stretch);
    target.lineWidth = 2 * Math.abs(weight) * px * zoom;
    target.lineJoin = "round";
  };
  place(pen);
  pen.fillText(text, 0, 0);
  // Stroking the outline grows each stem by half the line on either side;
  // erasing along it shrinks them the same way.
  if (weight > 0) {
    pen.strokeStyle = context.fillStyle;
    pen.strokeText(text, 0, 0);
  } else if (weight < 0) {
    // Skia ignores destination-out on transformed text, so erase through a mask.
    const mask = createCanvas(big.width, big.height);
    const eraser = mask.getContext("2d");
    place(eraser);
    eraser.strokeStyle = "#000";
    eraser.strokeText(text, 0, 0);
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.globalCompositeOperation = "destination-out";
    pen.drawImage(mask, 0, 0);
  }

  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  if (blur > 0) {
    // Skia blurs a scaled draw in source pixels, so shrink first, then blur 1:1.
    const small = createCanvas(right - left, bottom - top);
    const shrink = small.getContext("2d");
    shrink.imageSmoothingEnabled = true;
    shrink.imageSmoothingQuality = "high";
    shrink.drawImage(big, 0, 0, right - left, bottom - top);
    context.filter = `blur(${blur}px)`;
    context.drawImage(small, left, top);
  } else {
    context.drawImage(big, left, top, right - left, bottom - top);
  }
  context.restore();
}

type Sample = { text: string; x0: number; y0: number; x1: number; y1: number; baseline: number };

function darknessByRow(data: Uint8ClampedArray, width: number, x0: number, x1: number, y0: number, y1: number) {
  const rows: number[] = [];
  for (let y = y0; y < y1; y += 1) {
    let sum = 0;
    for (let x = x0; x < x1; x += 1) {
      const index = (y * width + x) * 4;
      sum += 255 - (data[index] + data[index + 1] + data[index + 2]) / 3;
    }
    rows.push(sum);
  }
  return rows;
}

/**
 * How far, in pixels, to move the estimated baseline so Inter rendered here
 * lines up with the printed samples row for row.
 */
export function fitBaseline(image: { data: Uint8ClampedArray; width: number }, samples: Sample[], size: number) {
  registerFonts();
  let best = { shift: 0, error: Infinity };
  for (let shift = -2; shift <= 2; shift += 1) {
    let error = 0;
    for (const sample of samples) {
      const left = Math.ceil(sample.x0) + 3;
      const right = Math.floor(sample.x1) - 3;
      const top = Math.ceil(sample.y0) + 3;
      const bottom = Math.floor(sample.y1) - 3;
      const printed = darknessByRow(image.data, image.width, left, right, top, bottom);
      const trial = createCanvas(right - left, bottom - top);
      const context = trial.getContext("2d");
      context.fillStyle = "#fff";
      context.fillRect(0, 0, trial.width, trial.height);
      context.fillStyle = "#000";
      context.font = `${size}px "${FAMILY}"`;
      const width = context.measureText(sample.text).width;
      fillHinted(context, sample.text, (sample.x0 + sample.x1) / 2 - width / 2 - left, sample.baseline + shift - top, size, false);
      const drawn = darknessByRow(context.getImageData(0, 0, trial.width, trial.height).data, trial.width, 0, trial.width, 0, trial.height);
      const scale = printed.reduce((a, b) => a + b, 0) / Math.max(1, drawn.reduce((a, b) => a + b, 0));
      for (let row = 0; row < printed.length; row += 1) error += (printed[row] - drawn[row] * scale) ** 2;
    }
    if (error < best.error) best = { shift, error };
  }
  return best.shift;
}

/**
 * Ink in a cell relative to its paper, ignoring faint noise: how much there is
 * (`sum`), how much of it is fully dark (`sharp`, which blur lowers), and the
 * luminance of its darkest tenth (`core`).
 */
function inkStats(data: Uint8ClampedArray, width: number, x0: number, x1: number, y0: number, y1: number, paper: number, ink: number) {
  const contrast = Math.max(1, paper - ink);
  let sum = 0;
  let squares = 0;
  const dark: number[] = [];
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const index = (y * width + x) * 4;
      const lum = (data[index] + data[index + 1] + data[index + 2]) / 3;
      const darker = paper - lum;
      if (darker <= contrast * 0.06) continue;
      const share = Math.min(1, darker / contrast);
      sum += share;
      squares += share * share;
      dark.push(lum);
    }
  }
  dark.sort((a, b) => a - b);
  const tenth = dark.slice(0, Math.max(1, Math.round(dark.length * 0.1)));
  return { sum, sharp: sum ? squares / sum : 0, core: tenth[Math.floor(tenth.length / 2)] ?? paper };
}

function paperAt(data: Uint8ClampedArray, width: number, x0: number, x1: number, y0: number, y1: number) {
  const corners = [
    [x0, y0],
    [x1 - 1, y0],
    [x0, y1 - 1],
    [x1 - 1, y1 - 1],
  ].map(([x, y]) => {
    const index = (y * width + x) * 4;
    return (data[index] + data[index + 1] + data[index + 2]) / 3;
  });
  return corners.sort((a, b) => a - b)[2];
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** Finds where an increasing (or, with `falling`, decreasing) function of x crosses `target`. */
function bisect(low: number, high: number, target: number, at: (x: number) => number, falling = false) {
  const below = (x: number) => (falling ? at(x) > target : at(x) < target);
  if (!below(low)) return low;
  if (below(high)) return high;
  for (let step = 0; step < 7; step += 1) {
    const middle = (low + high) / 2;
    if (below(middle)) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/**
 * How Inter Regular drawn here has to look to pass for the printed samples: the
 * stroke weight that carries as much ink, the blur that softens its edges as
 * much, and the ink colour its strokes would have before that blur lightened
 * them. Each is fitted per printed time and the median kept, so one smudged or
 * misread cell cannot skew it.
 */
export function fitLook(image: { data: Uint8ClampedArray; width: number }, samples: Sample[], size: number, measured: Color) {
  registerFonts();
  const ink = ((measured[0] + measured[1] + measured[2]) / 3) * 255;
  const cells = samples
    .map((sample) => {
      const left = Math.ceil(sample.x0) + 3;
      const right = Math.floor(sample.x1) - 3;
      const top = Math.ceil(sample.y0) + 3;
      const bottom = Math.floor(sample.y1) - 3;
      if (right <= left || bottom <= top) return null;
      const paper = paperAt(image.data, image.width, left, right, top, bottom);
      return { sample, left, right, top, bottom, paper, printed: inkStats(image.data, image.width, left, right, top, bottom, paper, ink) };
    })
    .filter((cell) => cell != null && cell.printed.sum > 0)
    .slice(0, 8) as {
    sample: Sample;
    left: number;
    right: number;
    top: number;
    bottom: number;
    paper: number;
    printed: ReturnType<typeof inkStats>;
  }[];
  const plain = { look: { ...PLAIN }, color: measured };
  if (!cells.length) return plain;

  const drawn = (cell: (typeof cells)[number], look: Look, depth: number) => {
    const trial = createCanvas(cell.right - cell.left, cell.bottom - cell.top);
    const context = trial.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, trial.width, trial.height);
    context.fillStyle = css(deepen(measured, depth));
    context.font = `${size}px "${FAMILY}"`;
    const width = context.measureText(cell.sample.text).width;
    const x = (cell.sample.x0 + cell.sample.x1) / 2 - width / 2 - cell.left;
    fillHinted(context, cell.sample.text, x, cell.sample.baseline - cell.top, size, false, look);
    return inkStats(context.getImageData(0, 0, trial.width, trial.height).data, trial.width, 0, trial.width, 0, trial.height, 255, ink);
  };

  const look: Look = { ...PLAIN };
  let depth = 0;
  for (let round = 0; round < 3; round += 1) {
    look.weight = median(cells.map((cell) => bisect(-0.03, 0.08, cell.printed.sum, (weight) => drawn(cell, { ...look, weight }, depth).sum)));
    look.blur = median(cells.map((cell) => bisect(0, 3, cell.printed.sharp, (blur) => drawn(cell, { ...look, blur }, depth).sharp, true)));
    // Blur lightens the darkest strokes, so the true ink is darker than the
    // darkest printed pixels: deepen it until the blurred cores agree.
    depth = median(cells.map((cell) => bisect(0, 0.6, cell.printed.core, (value) => drawn(cell, look, value).core, true)));
  }
  if (Math.abs(look.weight) < 0.002) look.weight = 0;
  if (look.blur < 0.1) look.blur = 0;
  return { look, color: deepen(measured, depth) };
}

/** Moves `color` toward black by `depth` of the way. */
function deepen(color: Color, depth: number): Color {
  return color.map((channel) => channel * (1 - depth)) as Color;
}

function css([r, g, b]: Color) {
  return `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
}

class RasterSurface implements Surface {
  private context: SKRSContext2D;

  constructor(
    readonly canvas: Canvas,
    scaleX: number,
    scaleY: number,
    offsetX: number,
    offsetY: number,
    private readonly done: (canvas: Canvas) => Promise<void>,
  ) {
    registerFonts();
    this.context = canvas.getContext("2d");
    this.context.setTransform(scaleX, 0, 0, scaleY, offsetX, offsetY);
    this.context.textAlign = "left";
    this.context.textBaseline = "alphabetic";
  }

  rect(x0: number, y0: number, x1: number, y1: number, color: Color) {
    this.context.fillStyle = css(color);
    this.context.fillRect(x0, y0, x1 - x0, y1 - y0);
  }

  rule(x: number, y0: number, y1: number, fromY: number) {
    const half = 5;
    const left = Math.round(x) - half;
    const width = half * 2 + 1;
    const sample = this.context.getImageData(left, Math.round(fromY), width, 1);
    const top = Math.ceil(Math.min(y0, y1));
    const bottom = Math.floor(Math.max(y0, y1));
    for (let y = top; y <= bottom; y += 1) {
      const beside = this.context.getImageData(left - 4, y, 1, 1);
      const lum = (beside.data[0] + beside.data[1] + beside.data[2]) / 3;
      if (lum < 80) continue;
      this.context.putImageData(sample, left, y);
    }
  }

  private font(size: number, bold: boolean) {
    this.context.font = `${size}px "${bold ? FAMILY_BOLD : FAMILY}"`;
  }

  width(text: string, size: number, bold: boolean) {
    this.font(size, bold);
    return this.context.measureText(text).width;
  }

  text(text: string, cx: number, baseline: number, size: number, bold: boolean, color: Color, look: Look = PLAIN) {
    this.font(size, bold);
    this.context.fillStyle = css(color);
    fillHinted(this.context, text, cx - this.context.measureText(text).width / 2, baseline, size, bold, look);
  }

  finish() {
    return this.done(this.canvas);
  }
}

class VectorSurface implements Surface {
  constructor(
    private readonly page: PDFPage,
    private readonly regular: PDFFont,
    private readonly bold: PDFFont,
    /** Located pixels per point. */
    private readonly scale: number,
    private readonly pageHeight: number,
    private readonly offsetX: number,
    private readonly offsetY: number,
  ) {}

  private x(value: number) {
    return this.offsetX + value / this.scale;
  }

  private y(value: number) {
    return this.offsetY + this.pageHeight - value / this.scale;
  }

  rule(x: number, y0: number, y1: number, _fromY: number) {
    this.rect(x - 0.6, y0, x + 0.6, y1, [0, 0, 0]);
  }

  rect(x0: number, y0: number, x1: number, y1: number, color: Color) {
    this.page.drawRectangle({
      x: this.x(x0),
      y: this.y(y1),
      width: (x1 - x0) / this.scale,
      height: (y1 - y0) / this.scale,
      color: rgb(...color),
      borderWidth: 0,
    });
  }

  width(text: string, size: number, bold: boolean) {
    return (bold ? this.bold : this.regular).widthOfTextAtSize(text, size / this.scale) * this.scale;
  }

  text(text: string, cx: number, baseline: number, size: number, bold: boolean, color: Color, look: Look = PLAIN) {
    const width = this.width(text, size, bold);
    // PDF text can be stroked as well as filled, which thickens it; it cannot be
    // thinned, and vector text has no blur to match.
    const stroke = look.weight > 0 ? 2 * look.weight * (size / this.scale) : 0;
    if (stroke) {
      this.page.pushOperators(
        pushGraphicsState(),
        setTextRenderingMode(TextRenderingMode.FillAndOutline),
        setLineWidth(stroke),
        setLineJoin(LineJoinStyle.Round),
        setStrokingColor(rgb(...color)),
      );
    }
    this.page.drawText(text, {
      x: this.x(cx - width / 2),
      y: this.y(baseline),
      size: size / this.scale,
      font: bold ? this.bold : this.regular,
      color: rgb(...color),
    });
    if (stroke) this.page.pushOperators(popGraphicsState());
  }

  async finish() {}
}

export type Placement = { name: string; ref: PDFRef; a: number; d: number; e: number; f: number; width: number; height: number; jpeg: Buffer };

function pageContent(pdf: PDFDocument, page: PDFPage) {
  const contents = page.node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray().map((item) => pdf.context.lookup(item)) : [contents];
  return streams
    .map((stream) => (stream instanceof PDFRawStream ? Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1") : ""))
    .join("\n");
}

/** The JPEG drawn over most of the page, as jsPDF and scanner exports do. */
export function pageImage(pdf: PDFDocument, page: PDFPage): Placement | null {
  const xobjects = page.node.Resources()?.lookupMaybe(PDFName.of("XObject"), PDFDict);
  if (!xobjects) return null;
  const { width: pageWidth, height: pageHeight } = page.getSize();
  const pattern = /(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+cm\s+\/([^\s/]+)\s+Do/g;
  let best: Placement | null = null;
  for (const match of pageContent(pdf, page).matchAll(pattern)) {
    const [a, b, c, d, e, f] = match.slice(1, 7).map(Number);
    if (b !== 0 || c !== 0 || a <= 0 || d <= 0) continue;
    const ref = xobjects.get(PDFName.of(match[7]));
    if (!(ref instanceof PDFRef)) continue;
    const stream = pdf.context.lookup(ref);
    if (!(stream instanceof PDFRawStream)) continue;
    const dict = stream.dict;
    if (dict.get(PDFName.of("Subtype"))?.toString() !== "/Image") continue;
    if (dict.get(PDFName.of("Filter"))?.toString() !== "/DCTDecode") continue;
    if (a * d < pageWidth * pageHeight * 0.5) continue;
    if (!best || a * d > best.a * best.d) {
      best = {
        name: match[7],
        ref,
        a,
        d,
        e,
        f,
        width: Number(dict.get(PDFName.of("Width"))?.toString()),
        height: Number(dict.get(PDFName.of("Height"))?.toString()),
        jpeg: Buffer.from(stream.contents),
      };
    }
  }
  return best;
}

/**
 * Draws straight into the page's photo, in its pixels, so added text is
 * rasterised like the printed text.
 */
export async function imageSurface(pdf: PDFDocument, placement: Placement): Promise<Surface> {
  const stream = pdf.context.lookup(placement.ref) as PDFRawStream;
  const photo = await loadImage(placement.jpeg);
  const canvas = createCanvas(photo.width, photo.height);
  canvas.getContext("2d").drawImage(photo, 0, 0);
  return new RasterSurface(canvas, 1, 1, 0, 0, async (patched) => {
    const jpeg = patched.toBuffer("image/jpeg", 100);
    const dict = stream.dict.clone(pdf.context);
    dict.set(PDFName.of("Length"), pdf.context.obj(jpeg.length));
    dict.delete(PDFName.of("DecodeParms"));
    pdf.context.assign(placement.ref, PDFRawStream.of(dict, new Uint8Array(jpeg)));
  });
}

/** Vector text on the page, for PDFs that are not a single photo. */
export async function vectorSurface(pdf: PDFDocument, page: PDFPage, scale: number, pageHeight: number): Promise<Surface> {
  return new VectorSurface(page, await embedInter(pdf), await embedInter(pdf, true), scale, pageHeight, 0, 0);
}

/** For photo uploads: draws on a copy of the photo, then places it on `page`. */
export function photoSurface(pdf: PDFDocument, page: PDFPage, source: Canvas, box: { x: number; y: number; width: number; height: number }): Surface {
  registerFonts();
  const canvas = createCanvas(source.width, source.height);
  canvas.getContext("2d").drawImage(source, 0, 0);
  return new RasterSurface(canvas, 1, 1, 0, 0, async (patched) => {
    const image = await pdf.embedJpg(patched.toBuffer("image/jpeg", 95));
    page.drawImage(image, box);
  });
}
