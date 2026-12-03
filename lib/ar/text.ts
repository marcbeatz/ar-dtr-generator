// The PDF falls back to standard Times on the server, which prints Latin-1 only.

export function plain(text: string) {
  return text
    .replace(/[●○•◦]/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/[^\x00-\xFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Characters plain() would drop, so the user can be told instead of losing them silently. */
export function unprintable(text: string): string[] {
  const found = new Set<string>();
  for (const char of text) {
    if (/\s/.test(char) || /[●○•◦‘’“”–—]/.test(char)) continue;
    if (char.codePointAt(0)! > 0xff) found.add(char);
  }
  return [...found];
}
