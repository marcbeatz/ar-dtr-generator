# AR with AI: polish and generate

## Intent
The Accomplishment Report (AR) is made twice a month. Today the user writes every word themselves in the AR editor. Two AI features make this faster and the result better:

1. **Pagandahin (AI)**: rewrite what is already in the editor with correct grammar, clearer wording and more detail, so it reads like a well-written government report.
2. **Gawin ng AI**: write a whole AR from a short interview. The user names their project(s), dumps rough notes, answers up to 5 follow-up questions, and gets a finished draft.

About 10 people use the site, all behind the shared site password. The AI is Google Gemini on its free tier (the user's choice, to keep cost at zero).

## Goals
- Polish fixes grammar, rewrites into plain formal English, and adds detail and sub-bullets.
- **The AI may add plausible details the user did not write** (test cases, counts, specifics). The user chose this knowingly. Because of it, nothing the AI writes reaches the editor until the user has seen it and pressed **Gamitin ito**.
- Generate asks what project(s) the user handles first, then notes per project, then at most 5 AI-chosen follow-ups, then writes the draft.
- The output reads as written by a person, not by an AI (see Writing rules).
- Screenshots stay attached to the bullets they belong to after a polish.
- Usage is capped per browser: **5 Generates and 5 polishes per day**, reset at midnight Philippine time.

## Non-goals
- Sending screenshots to the AI. Text only.
- Server-side enforcement of the daily cap, a database, or accounts. The cap is per browser and can be bypassed by clearing site data; the user accepted this because only password holders can reach the site.
- Streaming responses.
- Keeping a half-finished Generate interview across a reload.
- AI for the DTR.
- Rewriting section headings or the intro line. Headings are project names; the intro comes from the details card.

## Anti-goals (failure even if it "works")
- After a polish, a screenshot sits under the wrong bullet.
- AI text lands in the editor or the PDF without the user seeing it first.
- The result sounds AI-written ("leveraged", "seamless", "robust" and the like).
- An AI error, refusal or limit wipes or changes the editor.
- The Gemini key reaches the browser.
- The AI writes characters the PDF cannot print, and they vanish from the PDF.

## Constraints
- Next.js 15 App Router on Vercel. Every `/api/*` route is already behind the site-password middleware ([middleware.ts](../../../middleware.ts)), so only password holders can spend the Gemini quota.
- The report model is `Report → sections → bullets { id, text, children, images }` ([lib/ar/report.ts](../../../lib/ar/report.ts)). `docToReport` gives each bullet a stable id `"<section>-<bullet>"` by position ([lib/ar/document.ts](../../../lib/ar/document.ts)), and `reportToDoc` turns a report back into editor content.
- The editor supports only level-2 headings, two-level bullet lists, the intro paragraph and block images. The AI output must fit this: sections, bullets, one level of sub-bullets.
- The PDF prints Latin-1 only ([lib/ar/text.ts](../../../lib/ar/text.ts)). Smart quotes and dashes are mapped; anything else above U+00FF is dropped.
- UI text is casual Filipino, matching the rest of the app. The AR itself is in English.
- Gemini free tier: requests per minute and per day are capped per Google Cloud project; over the cap the API returns 429. Google may use free-tier prompts and responses to improve its products, and human reviewers may read them.
- Vercel function time: AI routes set `maxDuration = 60`.

## Approaches
1. **Structured JSON from Gemini (chosen).** Gemini is constrained to a JSON schema that matches the report model. Polish is keyed by bullet id, so the server can prove every bullet came back once and in place, and screenshots are re-attached by id. Generate returns either the next question or the finished report, so the AI picks follow-ups that fit the notes and can stop early.
2. Plain text parsed by the existing commit parser ([lib/ar/format.ts](../../../lib/ar/format.ts)). Less code, but one line of drift puts bullets under the wrong section, and screenshot matching becomes guesswork.
3. Fixed questions written by us, one Gemini call at the end. Simplest, but every AR gets the same generic questions, which works against the "specific and realistic" goal.

The user picked 1.

## Design

### Gemini access
- New dependency: `@google/genai` (Google's official SDK).
- `lib/ai/gemini.ts` is the only file that imports it. It exposes one helper that sends a prompt with a JSON schema and returns the parsed object, so the provider can be swapped later by changing this file.
- Key from `GEMINI_API_KEY`. Model from `GEMINI_MODEL`, defaulting to the current Flash model with a free tier. **Builder:** confirm the model name and the structured-output call shape against the live docs at build time; the API has moved between `responseSchema` and newer forms.
- Add `GEMINI_API_KEY=` and `GEMINI_MODEL=` to [.env.example](../../../.env.example).
- Errors are mapped to Filipino messages the UI shows as is:
  - key missing → 503, "Wala pang AI key na naka-set."
  - Gemini 429 → 429, "Pagod na ang AI ngayon. Subukan ulit mamaya."
  - safety block, empty or invalid output after one retry → 502, "Hindi nakabuo ng maayos na sagot ang AI. Subukan ulit."
  - anything else → 502 with a generic retry message.

### Shared logic: `lib/ar/ai.ts` (pure, unit-tested)
- JSON schemas for both routes.
- Prompt builders (Writing rules below).
- `checkPolish(sent, returned)`: every sent bullet id comes back exactly once, no new ids, every text is non-empty. Fails → the route retries once, then errors.
- `applyPolish(report, polished)`: replaces each bullet's `text` and `children` by id and leaves `heading`, `intro`, `images` and order untouched.
- `cleanText(text)`: maps smart quotes and dashes like `plain()` does and removes characters above U+00FF, so nothing silently disappears from the PDF.

### `POST /api/ar/polish`
- Request: `{ context: { position, project, period }, bullets: [{ id, section, text, children }] }`. The client sends only bullets with text; image-only bullets are left out and stay as they are.
- Response: `{ bullets: [{ id, text, children }] }`, validated by `checkPolish` and cleaned by `cleanText`.
- Body limit about 50 KB of text; over it → 413 with a Filipino message.

### `POST /api/ar/generate`
- Request: `{ context: { position, project, period, intro }, projects: string[], notes: [{ project, text }], turns: [{ question, answer | null }], finish: boolean }`. `answer: null` means the user pressed Laktawan.
- Response is one of:
  - `{ question: string }`, the next follow-up, when `turns.length < 5` and `finish` is false and the AI wants more;
  - `{ report: { sections: [{ heading, bullets: [{ text, children }] }] } }`.
- When `turns.length >= 5` or `finish` is true, the route asks for a report only. If the model still returns a question, the route asks once more for the report, then errors.
- The browser holds the whole interview and sends it each time. Nothing is stored on the server.

### Writing rules (in both prompts)
- English, past tense, the plain style of a Philippine government accomplishment report. Bullets are short action phrases ("Tested the …", "Coordinated with …"). No trailing periods.
- Specific nouns over adjectives: feature names, screens, modules, ticket ids, counts.
- Never use: leverage, seamless, robust, streamline, utilize, delve, comprehensive, cutting-edge, ensure, spearhead, synergy, "in order to". No emoji, no bold markers, ASCII punctuation only.
- Vary bullet length; not every bullet gets sub-bullets.
- Details may be added where plausible, consistent with what the user wrote and within the cutoff dates.
- Meetings go in a section named `MEETINGS`, placed last.
- Polish: keep the same bullets in the same order, return every id, never merge, split, drop or add main bullets; sub-bullets may be rewritten or added (at most one level).
- Generate: one section per project the user named, headings exactly as typed. If the editor already has bullets, the first few are sent as a style example.
- Follow-ups: one question at a time, short, in casual Filipino or Taglish like the app, about what the notes leave out. Priority: specific names (features, tickets, screens) → status (done, ongoing, UAT, deployed) → counts → meetings and coordination. Never ask what the notes already answer.

### Daily cap: `lib/ar/quota.ts`
- `localStorage` key `ar:ai-usage` = `{ day: "YYYY-MM-DD" in Asia/Manila, polish: n, generate: n }`. A new day resets both to 0.
- A use is counted only when the AI result arrives: a polish result, or a Generate final report. Follow-up questions, errors and retries do not count. **Huwag na** after a result still counts, since the AI work was done.
- Buttons show what is left ("3 na lang ngayong araw"). At 0, the button is disabled with "Balik ka bukas."

### UI
- **Savebar:** the disabled "Estilo" radio group is removed and replaced by a **Pagandahin (AI)** button. It is disabled when the editor has no bullets, while busy, or when the cap is used up.
- **Toolbar:** a **Gawin ng AI** button next to "I-paste ang commits", since both fill the editor.
- Both open a `<dialog>`, following [CommitDialog.tsx](../../../components/ar/CommitDialog.tsx) (showModal, Escape closes, focus returns).

**Polish dialog**
- Opens straight into "Pinapaganda…" while the request runs.
- Then a review list per section: each bullet shows **Dati** (old) and **Bago** (new), with sub-bullets.
- **Gamitin ito** applies `applyPolish`, rebuilds the doc with `reportToDoc`, re-attaches image sources as `insertSection` in [Editor.tsx](../../../components/ar/Editor.tsx) does, and sets it through the editor so **Bawiin** (undo) restores the original. **Huwag na** closes and changes nothing.
- Errors are shown inline with **Subukan ulit**.

**Generate dialog** (step counter in the corner)
1. "Anong project ang hawak mo ngayong cutoff?" An empty text box. Commas or new lines separate several projects.
2. "Ano'ng ginawa mo sa {project}?" One notes box per project, on one screen. Paste commits, tickets or rough notes.
3. Follow-ups from the AI, "1 / 5" up to "5 / 5". Each has an answer box, **Laktawan**, **Gawin na** and **Sagot →**.
4. The review panel, showing only the new draft. If the editor is empty: **Gamitin ito**. If not: **Palitan lahat** or **Idagdag**, where Idagdag merges each section with `mergeSection(…, "add")` from [lib/ar/arrange.ts](../../../lib/ar/arrange.ts).

- **Gawin na** is available from step 2 on.
- Closing the dialog after answering anything asks for confirmation first, since the interview is not saved.

### Tests (Vitest, no live Gemini calls)
- `checkPolish`: missing id, extra id, duplicate id, empty text.
- `applyPolish`: images and headings stay; text and children change by id.
- `cleanText`: smart punctuation mapped; non-Latin-1 removed.
- Quota: counting, the cap at 5, reset across midnight Asia/Manila.
- Generate route logic with the Gemini helper mocked: forced report at 5 turns and on `finish`; one retry when a question comes back instead.

## Left to the builder
- Exact Gemini model name and SDK call shape (check the live docs).
- Exact Filipino wording of buttons, notes and errors, in the app's existing tone.
- Styling, reusing the classes in [app/globals.css](../../../app/globals.css).
- Splitting step 1 into project names (commas and new lines; trim; drop blanks and duplicates).
