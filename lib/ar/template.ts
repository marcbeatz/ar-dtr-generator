import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Letterhead } from "./letterhead";

// The DICT header and footer, cut once from a finished AR by
// scripts/extract-letterhead.ts, so reports need no upload.
let cached: Promise<Letterhead> | null = null;

async function read(): Promise<Letterhead> {
  const folder = path.join(process.cwd(), "assets/ar");
  const [header, footer, frame] = await Promise.all([
    readFile(path.join(folder, "header.png")),
    readFile(path.join(folder, "footer.png")),
    readFile(path.join(folder, "frame.json"), "utf8"),
  ]);
  return { header, footer, ...(JSON.parse(frame) as Omit<Letterhead, "header" | "footer">) };
}

export function loadTemplate(): Promise<Letterhead> {
  cached ??= read().catch((error) => {
    cached = null;
    throw error;
  });
  return cached;
}
