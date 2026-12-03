// Clipboard rules for the AR editor.

type Clipboard = { text: string; html: string; files: number };

const textOf = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").trim();

/**
 * Some apps (Excel, Office, Notes) put a picture of the copied text on the
 * clipboard next to the text itself. Text wins, so a copied list never turns
 * into an image; files are used only when nothing readable came with them.
 */
export function pastesAsImages(clipboard: Clipboard): boolean {
  if (!clipboard.files) return false;
  return !clipboard.text.trim() && !textOf(clipboard.html);
}

/**
 * Images in pasted HTML that this editor did not create (from web pages or
 * Google Docs). They can't be kept: the PDF only prints screenshots stored here.
 */
export function foreignImageCount(html: string): number {
  return (html.match(/<img\b[^>]*>/gi) ?? []).filter((tag) => !/\bdata-id=/i.test(tag)).length;
}
