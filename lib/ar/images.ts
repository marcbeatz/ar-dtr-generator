import { del, get, keys, set } from "idb-keyval";
import type { Report } from "./report";

export const MAX_EDGE = 1600;
export const JPEG_QUALITY = 0.82;
export const PAYLOAD_LIMIT = 4_000_000;
export const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];

const PREFIX = "ar-img:";

export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** Whether the upload fits, and if not, how many of the largest images to drop. */
export function payloadCheck(sizes: number[], jsonBytes: number, limit = PAYLOAD_LIMIT) {
  const totalBytes = sizes.reduce((sum, size) => sum + size, 0) + jsonBytes;
  let removeCount = 0;
  let remaining = totalBytes;
  for (const size of [...sizes].sort((a, b) => b - a)) {
    if (remaining <= limit) break;
    remaining -= size;
    removeCount += 1;
  }
  return { ok: totalBytes <= limit, totalBytes, removeCount };
}

export function missingImages(report: Report, available: Set<string>): string[] {
  const ids = report.sections.flatMap((section) => [...section.images, ...section.bullets.flatMap((bullet) => bullet.images)]);
  return ids.filter((id) => !available.has(id));
}

// Browser only: shrinks a screenshot so many of them fit under the upload limit.
export async function compressImage(file: File): Promise<Blob> {
  if (!ACCEPTED.includes(file.type)) throw new Error("PNG, JPEG o WebP lang ang puwede.");
  const bitmap = await createImageBitmap(file);
  const size = fitWithin(bitmap.width, bitmap.height, MAX_EDGE);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Hindi kaya ng browser na 'to mag-process ng larawan.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, size.width, size.height);
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Hindi mabasa ang larawang 'yan."))), "image/jpeg", JPEG_QUALITY),
  );
}

export function saveImage(id: string, blob: Blob): Promise<void> {
  return set(PREFIX + id, blob);
}

export function loadImage(id: string): Promise<Blob | undefined> {
  return get<Blob>(PREFIX + id);
}

export async function deleteImagesExcept(keep: Set<string>): Promise<void> {
  const stored = (await keys()).filter((key): key is string => typeof key === "string" && key.startsWith(PREFIX));
  await Promise.all(stored.filter((key) => !keep.has(key.slice(PREFIX.length))).map((key) => del(key)));
}
