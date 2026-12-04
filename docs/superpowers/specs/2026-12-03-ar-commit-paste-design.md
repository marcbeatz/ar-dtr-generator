# AR generator: paste commits straight from Notes

## Why
The slowest part of making the Accomplishment Report is reshaping commits copied from Notes into the editor's heading / bullet / indented format. AR bullets are commits: the subject becomes the bullet and the body becomes the sub-bullets. Notes store them as "subject, blank line, body" blocks.

## Goal
Paste commits as-is, type the project heading once, and get AR-ready bullets with no hand edits.
- Non-goals: remembering the profile or letterhead, fetching from git, AI rewording.
- Anti-goal: changing wording the user wrote.

## Approaches
1. **Commit paste box that converts into the existing editor (chosen).** Cheap, no new dependencies. The preview, per-bullet screenshots and the PDF builder stay unchanged.
2. Fetch commits from git. Needs repo credentials on Vercel and skips the curating already done in Notes.
3. AI rewrite. Subjects already read as AR bullets, so this adds an API key and cost and risks changed wording.

## Conversion rules (`commitsToNotes` in lib/ar/format.ts)
- Blocks are split on blank lines. The first line of a block is the subject and becomes a bullet. The other lines in the block become sub-bullets.
- A block that follows a subject with no body is that subject's body when it reads like prose. That means any of these:
  - it has more than one line or more than one sentence;
  - it has more than 14 words;
  - its first word looks like a noun or article rather than an imperative verb ("The", "Filers", "Name,").
- Body lines are split into sentences at `.`/`!`/`?` followed by a capital letter, so `47.02` stays intact.
- Trailing periods are dropped. Leading `-`, `*` and `•` markers are stripped. Git noise lines (`commit <hash>`, `Author:`, `Date:`, `Co-Authored-By:`, `Signed-off-by:`, bare hashes) are dropped.
- Output uses explicit markers: `# Heading`, `- Subject`, `  - Body`. `formatNotes` now treats `# ` lines as headings, so project names with spaces work.

## UI (components/ArStudio.tsx)
- A Project heading field, remembered in localStorage, and a paste box.
- Both buttons act only on the section whose heading matches the project (case-insensitive), through `mergeCommits`. The intro line and every other section, such as MEETINGS, are kept.
  - **Replace <project> bullets** swaps out last period's bullets in that section.
  - **Add to <project>** appends to them.
  - With no matching section, a new one goes before MEETINGS, or at the end.
- Screenshots are keyed by bullet position and text, so screenshots on untouched bullets stay attached.
- The live preview shows the result, so a misread line can be fixed in the editor.

## Known limit
A short one-sentence body that opens like an imperative verb ("Show the banner on mobile.") is read as a separate commit. Indent it in the editor to fix.
