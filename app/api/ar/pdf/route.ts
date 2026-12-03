import { buildArPdf, type ArPdfInput } from "@/lib/ar/pdf";
import type { Report } from "@/lib/ar/report";
import { loadRaster } from "@/lib/extract";
import { downloadName } from "@/lib/filename";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BODY_LIMIT = 4_500_000;

type Payload = Omit<ArPdfInput, "intro" | "sections"> & { report: Report };

async function asPng(file: File) {
  const bytes = Buffer.from(await file.arrayBuffer());
  if (file.type.includes("png") || bytes[0] === 0x89) return bytes;
  if (file.type.includes("jpeg") || (bytes[0] === 0xff && bytes[1] === 0xd8)) return bytes;
  const canvas = await loadRaster(bytes);
  return canvas.toBuffer("image/png");
}

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > BODY_LIMIT) {
    return Response.json({ error: "The images are too large to send. Remove some and try again." }, { status: 413 });
  }
  const form = await request.formData();
  const payload = form.get("payload");
  if (typeof payload !== "string") {
    return Response.json({ error: "The report is missing. Generate the preview again." }, { status: 400 });
  }
  try {
    const { report, ...people } = JSON.parse(payload) as Payload;
    const images = new Map<string, Buffer>();
    for (const entry of form.getAll("images")) {
      if (entry instanceof File) images.set(entry.name, await asPng(entry));
    }
    const pick = (ids: string[]) => ids.map((id) => images.get(id)).filter((image): image is Buffer => Boolean(image));
    const pdf = await buildArPdf({
      ...people,
      intro: report.intro,
      sections: report.sections.map((section) => ({
        heading: section.heading,
        images: pick(section.images),
        bullets: section.bullets.map((bullet) => ({ text: bullet.text, children: bullet.children, images: pick(bullet.images) })),
      })),
    });
    const filename = downloadName("AR", people.name, people.period);
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not build the accomplishment report.";
    return Response.json({ error: message }, { status: 422 });
  }
}
