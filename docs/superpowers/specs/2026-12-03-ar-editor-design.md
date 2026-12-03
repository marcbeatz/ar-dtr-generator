# AR editor: write, preview, download

## Intent
Making the twice-monthly Accomplishment Report (AR) should take minutes. Today the user uploads an old AR to get the letterhead and their details, pastes text in a special plain-text format, and attaches screenshots one bullet at a time. Instead, the user writes the AR in a WYSIWYG editor (notes, bullets and screenshots in place), generates a preview of the finished report, checks it, and downloads the PDF. The PDF uses the same DICT template as `AR - Asoy, Marc Louie_November 16-30, 2026.pdf`.

The user's accomplishments are their git commits, saved in Notes as "subject, blank line, body". The subject becomes a bullet and the body becomes sub-bullets. Screenshots are proof and are optional.

The user asked that UI and UX follow best practices throughout.

## Goals
- No file upload needed to make an AR.
- A rich editor with headings, two-level bullets and images placed where they belong. Images can be added by upload button, paste or drag-drop.
- A two-step output: **Generate preview**, then **Download PDF** of exactly what was previewed.
- **Arranged** preview: deterministic clean-up that never changes words.
- **Arranged + AI polish** is shown as a disabled option labelled "Coming soon". It is not built in this round; the user decided to ship Arranged only for now.
- Details typed once: name, position/SG, project, bureau, approver, intro line.
- A refresh never loses work.

## Non-goals
- AI polish this round: no API route, no Anthropic SDK, no API key. Only the disabled "Coming soon" option.
- Cloud storage, accounts, sharing.
- Signature images or digital signing; the boxes stay blank as today.
- DOCX export, git integration, editing the letterhead.

## Anti-goals (failure even if it "works")
- The downloaded PDF differs from the preview.
- The arranged preview changes the user's words.
- The editor allows formatting the PDF can't draw (bold, colours, tables), so the preview surprises the user.
- A refresh, or a mistaken click, wipes a draft without asking.

## Constraints (from the code and the platform)
- Next.js 15 App Router on Vercel. The PDF is built server-side with pdf-lib in [lib/ar/pdf.ts](../../../lib/ar/pdf.ts), which already draws the whole template:
  - the title, the NAME/POSITION/PROJECT/BUREAU grid, bullets, images and page numbers;
  - the signature grid, pinned to the last page.

  Only the header and footer images and the frame box come from an upload, through [lib/ar/letterhead.ts](../../../lib/ar/letterhead.ts).
- Vercel limits a serverless request body to about 4.5 MB, so images must be shrunk in the browser before upload.
- On Vercel, fonts fall back to standard Times. `plain()` in pdf.ts strips characters outside Latin-1 (smart quotes and dashes are already mapped), so Arranged should warn about characters that would be dropped rather than lose them silently.
- Every `/api/*` route is already behind the site-password middleware.
- The editor must support only what the PDF renders:
  - level-2 headings (sections);
  - paragraphs (the intro only);
  - bullet lists, two levels deep;
  - block images.

## Approaches considered
1. **TipTap rich editor (chosen by the user).** Mature and built on ProseMirror, with keyboard nesting, paste and drop handling, undo and accessibility. Adds about 100 KB on the AR page. Needs a mapper from editor JSON to the report model.
2. Structured block editor with no new library. Maps directly onto the PDF but feels like a form and needs more clicks; not the WYSIWYG asked for.
3. Hand-rolled `contentEditable`. Rejected: lists, paste and undo are fragile.

## Decisions
### Letterhead without upload
- Run `readLetterhead` once on the November PDF, using a one-off script `scripts/extract-letterhead.ts`.
- Commit the result as `assets/ar/header.png`, `assets/ar/footer.png` and `assets/ar/frame.json` (headerHeight, footerHeight, left, right, top, bottom).
- `buildArPdf` takes the frame from these files instead of an upload. The header and footer crops contain no personal content.
- Ship `assets/ar/**` to the PDF route through `outputFileTracingIncludes` in [next.config.ts](../../../next.config.ts).

### Page layout (`/ar`)
1. **Your details** card. Shows a one-line summary when filled and expands to edit:
   - name, position/SG, project, bureau;
   - submitted-by title, approved-by name and title;
   - the default intro line, initially "Handled development systems testing of the following features identified in eGov systems:".

   Saved in `localStorage`. Open on first visit and collapsed afterwards.
2. **Period**: reuse `DateRangeField`. Default is the current half-month, the same rule as `DtrStudio`. Label via `periodFromParts`, e.g. "November 16-30, 2026".
3. **Editor** with a sticky toolbar:
   - Section heading, Bullet list, Indent and Outdent (also Tab and Shift-Tab), Image, Paste commits, Undo and Redo.
   - Every toolbar button has an `aria-label` and a tooltip showing its shortcut.
   - The empty state shows placeholder guidance: "Add a section like eFPS, then list what you did."
4. **Footer bar**:
   - Style radio: **Arranged** (selected) and **Arranged + AI polish**. The AI option is disabled and greyed out, with a "Coming soon" badge. It uses `aria-disabled` plus a visible description so screen readers announce why.
   - **Generate preview** button.
   - A "Saved" autosave indicator.
5. **Preview** replaces the editor area on the same page, so there is no modal to trap focus on mobile:
   - **← Back to edit** and **Download PDF**.
   - Pages are rendered client-side with pdfjs-dist (already a dependency) to canvases. This looks the same in every browser, including iOS Safari, where an iframe shows only the first page.
   - Focus moves to the preview heading when it opens and back to the Generate button on return.

### Editor rules
- TipTap StarterKit with bold, italic, strike, code, blockquote, code block, horizontal rule and ordered list turned off. Heading is limited to level 2.
- Images use the Image extension with an `id` attribute and no `src` persisted. The `src` is an object URL resolved from IndexedDB at load.
- List depth is capped at 2: Indent is a no-op at depth 2.
- **Paste commits** opens a dialog with a Project field (prefilled with the last one used, from the `ar:commit-project` key that already exists) and a textarea. It inserts a section heading plus a list at the cursor, using `commitsToNotes` → `formatNotes` from [lib/ar/format.ts](../../../lib/ar/format.ts). If a section with that heading exists, the dialog offers Replace or Add to it, reusing the `mergeCommits` semantics.
- An ordinary paste of plain text keeps TipTap's default behaviour; it is not auto-converted.
- **New AR** (in an overflow menu) clears the draft after a confirm dialog. The details and period stay.

### Images
- Added by toolbar button (multi-select), paste or drag-drop. Accepts PNG, JPEG and WebP; HEIC is rejected with a message.
- Shrunk in the browser to at most 1600 px on the long edge and re-encoded as JPEG at quality 0.82, then stored as a Blob in IndexedDB under the image id.
- If the total payload would exceed 4 MB, the preview is blocked with a message naming how many images to remove or shrink.
- An image belongs to the nearest preceding list item. Images before any bullet in a section belong to the section, which is drawn after its heading. The PDF builder gains this section-level image slot; today images exist only per bullet.

### Report model and mapping
- `lib/ar/document.ts` exposes `docToReport(json): Report`, where:
  - `Report = { intro, sections: [{ heading, images: id[], bullets: [{ id, text, children: string[], images: id[] }] }] }`;
  - bullet ids are stable, taken from the list item's position, so a later AI polish can map wording back to images.
- `reportToDoc(report)` does the reverse, for **Import from a previous AR**.

### Arranged mode (deterministic, `arrangeReport` in `lib/ar/arrange.ts`)
- Trim and collapse whitespace; drop trailing periods on bullets and sub-bullets.
- Drop empty bullets and empty sections; drop exact duplicate bullets within a section, keeping the first and merging their images.
- Move a section titled `MEETINGS` (case-insensitive) to the end.
- Use the details card's intro when the editor has none.
- Words are never changed.

### AI polish: deferred
Shown only as the disabled "Coming soon" option. Notes kept for when it is built:
- It would send text only, never images.
- It would check that no bullet or section was dropped or invented, falling back to Arranged if one was.
- It would offer **Use this wording** to copy the result into the editor.

### Preview and download
- **Generate preview:**
  1. Arrange the report.
  2. `POST /api/ar/pdf` as multipart: the JSON payload plus each image blob named by id. The route now takes no source file.
  3. Keep the returned PDF bytes, render them, and enable **Download PDF**.
- **Download** saves those exact bytes, named by `downloadName("AR", name, period)`.
- If the draft, details or period change after a preview, the preview shows "Edited since this preview" and Download is replaced by **Regenerate preview**, so a stale PDF can never be downloaded.
- **Busy and error states:**
  - Buttons show progress text ("Building preview…") and are disabled while busy.
  - Errors appear inline next to the action with a retry, and are announced through `aria-live`.

### Autosave
- The draft (TipTap JSON) and the period are saved to `localStorage` key `ar:draft`, debounced 500 ms. Images live in IndexedDB.
- Images no longer referenced by the draft are deleted when **New AR** runs.

### What happens to the old flow
- Drop the upload from `/ar`. Keep `readArUpload`, `/api/ar/parse` and `readLetterhead` for an **Import from a previous AR** link in the details card. It fills the details card and, if the editor is empty, the editor (via `reportToDoc`). This helps first-time setup and costs little, since the parser exists.
- `ArStudio.tsx` is replaced by the new page component.

## Left to the builder
- Component split, file names beyond those named above, and CSS, following the existing look in `app/globals.css`.
- Exact TipTap package versions and extension wiring.
- Unit tests for `docToReport`, `reportToDoc`, `arrangeReport` and `commitsToNotes`. Adding Vitest as a dev dependency is fine.
