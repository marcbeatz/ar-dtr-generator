import { readArUpload } from "@/lib/ar/parse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Mag-upload ng PDF o litrato ng accomplishment report." }, { status: 400 });
  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    const document = await readArUpload(bytes, file.type || "application/pdf");
    return Response.json(document);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Hindi mabasa ang accomplishment report na 'yan.";
    return Response.json({ error: message }, { status: 422 });
  }
}
