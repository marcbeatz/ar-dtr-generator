// The AR preview renders PDFs in the browser with pdf.js, which needs its
// worker served as a static file. Copied before dev and build so it always
// matches the installed pdfjs-dist version.
import { copyFile, mkdir } from "node:fs/promises";

await mkdir("public", { recursive: true });
await copyFile("node_modules/pdfjs-dist/build/pdf.worker.min.mjs", "public/pdf.worker.min.mjs");
