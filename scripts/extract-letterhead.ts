// One-off: cut the DICT header and footer from a finished AR so the app can
// build reports without an upload. Usage: npx tsx scripts/extract-letterhead.ts <ar.pdf>
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { readLetterhead } from "../lib/ar/letterhead";

async function main() {
  const source = process.argv[2];
  if (!source) throw new Error("Pass the path to a finished AR PDF.");
  const frame = await readLetterhead(await readFile(source), "application/pdf");
  const out = path.join(process.cwd(), "assets/ar");
  await writeFile(path.join(out, "header.png"), frame.header);
  await writeFile(path.join(out, "footer.png"), frame.footer);
  const { headerHeight, footerHeight, left, right, top, bottom } = frame;
  await writeFile(path.join(out, "frame.json"), `${JSON.stringify({ headerHeight, footerHeight, left, right, top, bottom }, null, 2)}\n`);
  console.log({ headerHeight, footerHeight, left, right, top, bottom });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
