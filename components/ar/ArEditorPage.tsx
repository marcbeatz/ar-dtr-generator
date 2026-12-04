"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { JSONContent } from "@tiptap/core";
import { DateRangeField, type DateRange } from "@/components/DateRangeField";
import { arrangeReport, isEmptyReport } from "@/lib/ar/arrange";
import { docToReport, hydrate, imageIds, reportToDoc } from "@/lib/ar/document";
import { clearDraft, fingerprint, loadDraft, loadProfile, missingFields, PROFILE_LABELS, saveDraft, saveProfile, type Draft, type Profile } from "@/lib/ar/draft";
import { applyPolish, type AiContext } from "@/lib/ar/ai";
import { mergeSection } from "@/lib/ar/arrange";
import { remaining, spend, type AiKind } from "@/lib/ar/quota";
import { deleteImagesExcept, loadImage, missingImages, payloadCheck, PAYLOAD_LIMIT } from "@/lib/ar/images";
import type { Report } from "@/lib/ar/report";
import type { Period } from "@/lib/dtr/types";
import { currentHalfMonth, periodFromParts } from "@/lib/period";
import { DetailsCard } from "./DetailsCard";
import { GenerateDialog } from "./GenerateDialog";
import { Editor, type EditorHandle } from "./Editor";
import { PolishDialog } from "./PolishDialog";
import { PreviewPane } from "./PreviewPane";

type Preview = { bytes: Uint8Array; filename: string; fingerprint: string; warnings: string[] };
type Parsed = {
  name?: string;
  position?: string;
  project?: string;
  bureau?: string;
  intro?: string;
  sections?: { heading: string; bullets: { text: string; children: string[] }[] }[];
  submittedName?: string;
  submittedTitle?: string;
  approvedName?: string;
  approvedTitle?: string;
  error?: string;
};

const EMPTY_DOC: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };
const megabytes = (bytes: number) => (bytes / 1_000_000).toFixed(1);

function reportImageIds(report: Report) {
  return report.sections.flatMap((section) => [...section.images, ...section.bullets.flatMap((bullet) => bullet.images)]);
}

function aiContext(profile: Profile, period: string): AiContext {
  return { position: profile.position, project: profile.project, period };
}

/** Up to 8 of the user's own bullets, so a generated AR sounds like them. */
function styleSample(doc: JSONContent): string[] {
  return docToReport(doc)
    .sections.flatMap((section) => section.bullets.map((bullet) => bullet.text.trim()))
    .filter(Boolean)
    .slice(0, 8);
}

export function ArEditorPage() {
  const editorRef = useRef<EditorHandle>(null);
  const generateButton = useRef<HTMLButtonElement>(null);
  const styleHint = useId();
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [period, setPeriod] = useState<Period>(() => currentHalfMonth(new Date()));
  const [initialDoc, setInitialDoc] = useState<JSONContent | null>(null);
  const [doc, setDoc] = useState<JSONContent>(EMPTY_DOC);
  const [saved, setSaved] = useState<"saved" | "saving">("saved");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [view, setView] = useState<"edit" | "preview">("edit");
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");
  const [missing, setMissing] = useState<(keyof Profile)[]>([]);
  const [polishOpen, setPolishOpen] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  // Bumped after each AI use so the "na lang" counts re-read storage.
  const [, setQuotaTick] = useState(0);

  // Restore the saved details and draft, with screenshots from IndexedDB.
  useEffect(() => {
    (async () => {
      const storedProfile = loadProfile();
      setProfile(storedProfile);
      setDetailsOpen(missingFields(storedProfile).length > 0);
      const draft = loadDraft();
      if (draft) {
        setPeriod(draft.period);
        const urls = new Map<string, string>();
        for (const id of imageIds(draft.doc)) {
          const blob = await loadImage(id).catch(() => undefined);
          if (blob) urls.set(id, URL.createObjectURL(blob));
        }
        const restored = hydrate(draft.doc, (id) => urls.get(id));
        setInitialDoc(restored);
        setDoc(restored);
      }
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (!ready) return;
    setSaved("saving");
    const timer = window.setTimeout(() => {
      saveDraft({ doc, period });
      setSaved("saved");
    }, 500);
    return () => window.clearTimeout(timer);
  }, [doc, period, ready]);

  // Leaving the page (close, reload, switching apps on a phone) saves at once,
  // so the debounce never costs the last words typed.
  const latest = useRef<Draft | null>(null);
  useEffect(() => {
    if (ready) latest.current = { doc, period };
  }, [doc, period, ready]);
  useEffect(() => {
    const flush = () => {
      if (latest.current) saveDraft(latest.current);
    };
    const onHidden = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, []);

  const draft: Draft = useMemo(() => ({ doc, period }), [doc, period]);
  const current = profile ? fingerprint(profile, draft) : "";
  const empty = useMemo(() => isEmptyReport(docToReport(doc)), [doc]);
  const stale = Boolean(preview && preview.fingerprint !== current);
  const polishLeft = ready ? remaining("polish") : 0;
  const generateLeft = ready ? remaining("generate") : 0;

  function countAiUse(kind: AiKind) {
    spend(kind);
    setQuotaTick((tick) => tick + 1);
  }

  function updateProfile(next: Profile) {
    setProfile(next);
    saveProfile(next);
    // Only fields already flagged by a preview attempt stay flagged until filled.
    setMissing((flagged) => {
      if (!flagged.length) return flagged;
      const blank = missingFields(next);
      return flagged.filter((key) => blank.includes(key));
    });
  }

  function updatePeriod(next: DateRange) {
    setPeriod(periodFromParts(next.month, next.year, next.startDay, next.endDay));
  }

  async function generate() {
    if (!profile || busy) return;
    const blank = missingFields(profile);
    if (blank.length) {
      setMissing(blank);
      setDetailsOpen(true);
      setError(`Kulang pa sa Mga detalye mo: ${blank.map((key) => PROFILE_LABELS[key]).join(", ")}.`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { report, warnings } = arrangeReport(docToReport(doc), { intro: profile.intro });
      const ids = [...new Set(reportImageIds(report))];
      const blobs = new Map<string, Blob>();
      for (const id of ids) {
        const blob = await loadImage(id).catch(() => undefined);
        if (blob) blobs.set(id, blob);
      }
      const lostImages = missingImages(report, new Set(blobs.keys()));
      if (lostImages.length) {
        warnings.push(`${lostImages.length} screenshot ang hindi mahanap sa browser na 'to kaya hindi isinama. Nag-ghost.`);
      }
      const payload = JSON.stringify({
        name: profile.name,
        position: profile.position,
        project: profile.project,
        bureau: profile.bureau,
        period: period.label,
        submittedName: profile.name,
        submittedTitle: profile.submittedTitle,
        approvedName: profile.approvedName,
        approvedTitle: profile.approvedTitle,
        report,
      });
      const check = payloadCheck([...blobs.values()].map((blob) => blob.size), payload.length);
      if (!check.ok) {
        setError(
          `${megabytes(check.totalBytes)} MB lahat ng screenshots; ${megabytes(PAYLOAD_LIMIT)} MB lang ang kaya. Magbawas ng mga ${check.removeCount} sa pinakamalalaki. Diet muna tayo.`,
        );
        return;
      }
      const body = new FormData();
      body.set("payload", payload);
      for (const [id, blob] of blobs) body.append("images", new File([blob], id, { type: blob.type || "image/jpeg" }));
      const response = await fetch("/api/ar/pdf", { method: "POST", body });
      if (!response.ok) {
        const json = (await response.json().catch(() => ({}))) as { error?: string };
        setError(json.error ?? "Hindi mabuo ang preview.");
        return;
      }
      const header = response.headers.get("Content-Disposition") ?? "";
      const match = header.match(/filename\*=UTF-8''([^;]+)/);
      setPreview({
        bytes: new Uint8Array(await response.arrayBuffer()),
        filename: match ? decodeURIComponent(match[1]) : "AR.pdf",
        fingerprint: fingerprint(profile, draft),
        warnings,
      });
      setView("preview");
    } catch {
      setError("Hindi maabot ang server. Baka nag-loloko na naman ang WiFi. Tingnan ang internet mo at subukan ulit.");
    } finally {
      setBusy(false);
    }
  }

  function download() {
    if (!preview) return;
    const url = URL.createObjectURL(new Blob([preview.bytes.slice()], { type: "application/pdf" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = preview.filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const returning = useRef(false);
  function backToEdit() {
    returning.current = true;
    setView("edit");
  }

  // Back from the preview, focus returns to the button that opened it, once
  // the editor area is visible again.
  useEffect(() => {
    if (view === "edit" && returning.current) {
      returning.current = false;
      generateButton.current?.focus();
    }
  }, [view]);

  async function startOver() {
    if (!window.confirm("Bagong AR? Mabubura ang laman ng editor pero maiiwan ang mga detalye mo. Sigurado ka na ba?")) return;
    clearDraft();
    await deleteImagesExcept(new Set()).catch(() => undefined);
    editorRef.current?.setDoc(EMPTY_DOC);
    setDoc(EMPTY_DOC);
    setPreview(null);
    setView("edit");
  }

  async function importPrevious(file: File) {
    if (!profile) return;
    setImporting(true);
    setError("");
    const body = new FormData();
    body.set("file", file);
    try {
      const response = await fetch("/api/ar/parse", { method: "POST", body });
      const json = (await response.json()) as Parsed;
      if (!response.ok) {
        setError(json.error ?? "Hindi ko mabasa ang file na 'yan.");
        return;
      }
      updateProfile({
        ...profile,
        name: profile.name || json.name || json.submittedName || "",
        position: json.position || profile.position,
        project: json.project || profile.project,
        bureau: json.bureau || profile.bureau,
        submittedTitle: json.submittedTitle || profile.submittedTitle,
        approvedName: json.approvedName || profile.approvedName,
        approvedTitle: json.approvedTitle || profile.approvedTitle,
        intro: json.intro || profile.intro,
      });
      if (editorRef.current?.isEmpty() && json.sections?.length) {
        editorRef.current.setDoc(
          reportToDoc({
            intro: "",
            sections: json.sections.map((section) => ({
              heading: section.heading,
              images: [],
              bullets: section.bullets.map((bullet) => ({ id: "", text: bullet.text, children: bullet.children, images: [] })),
            })),
          }),
        );
      }
    } catch {
      setError("Hindi ko mabasa ang file na 'yan.");
    } finally {
      setImporting(false);
    }
  }

  if (!ready || !profile) {
    return (
      <main>
        <h1 className="page-title">Accomplishment Report</h1>
        <p className="note" role="status">Kinukuha ang draft mo…</p>
      </main>
    );
  }

  return (
    <main className="ar-page">
      <h1 className="page-title">Accomplishment Report</h1>
      <p className="lede">Isulat ang mga ginawa mo (oo, pati 'yung meeting na puwede namang email na lang), lagyan ng screenshots, tapos silipin muna bago i-download.</p>

      <DetailsCard
        profile={profile}
        open={detailsOpen}
        importing={importing}
        missing={missing}
        onOpen={setDetailsOpen}
        onChange={updateProfile}
        onImport={importPrevious}
      />

      <div hidden={view !== "edit"}>
        <div className="panel ar-period">
          <DateRangeField
            className="period-range"
            label="Cutoff"
            required
            navigateMonths
            year={period.year}
            month={period.month}
            startDay={period.startDay}
            endDay={period.endDay}
            onChange={updatePeriod}
          />
        </div>

        <Editor ref={editorRef} initial={initialDoc} onChange={setDoc} onAiGenerate={() => setGenerateOpen(true)} aiGenerateLeft={generateLeft} />

        <div className="savebar">
          <div className="ai-action">
            <button
              className="ghost"
              type="button"
              disabled={busy || empty || polishLeft === 0}
              aria-describedby={`${styleHint}-ai`}
              onClick={() => setPolishOpen(true)}
            >
              Pagandahin (AI)
            </button>
            <span className="note ai-left" id={`${styleHint}-ai`}>
              {polishLeft === 0 ? "Ubos na ang 5 ngayong araw. Balik ka bukas." : `${polishLeft} na lang ngayong araw`}
            </span>
          </div>
          <div className="savebar-actions">
            <span className="save-state" role="status" aria-live="polite">{saved === "saving" ? "Sine-save…" : "Naka-save"}</span>
            <details className="more">
              <summary>Iba pa</summary>
              <div className="more-menu">
                <button className="ghost" type="button" onClick={startOver}>Bagong AR</button>
              </div>
            </details>
            {preview ? (
              <button className="ghost" type="button" onClick={() => setView("preview")}>Tingnan ang huling silip</button>
            ) : null}
            <button ref={generateButton} className="primary" type="button" disabled={busy || empty} aria-describedby={empty ? `${styleHint}-empty` : undefined} onClick={generate}>
              {busy ? "Binubuo ang silip…" : "Silipin muna"}
            </button>
          </div>
        </div>
        {empty ? <p className="note savebar-note" id={`${styleHint}-empty`}>Maglagay muna ng kahit isang bullet. Kahit isa lang, promise.</p> : null}
        {error ? (
          <div className="error-row" role="alert">
            <p className="error">{error}</p>
            {!missing.length ? <button className="ghost" type="button" onClick={generate} disabled={busy}>Subukan ulit</button> : null}
          </div>
        ) : null}
      </div>

      {profile ? (
        <PolishDialog
          open={polishOpen}
          report={docToReport(doc)}
          context={aiContext(profile, period.label)}
          onClose={() => setPolishOpen(false)}
          onSpend={() => countAiUse("polish")}
          onApply={(polished) => editorRef.current?.setReport(applyPolish(docToReport(doc), polished))}
        />
      ) : null}
      {profile ? (
        <GenerateDialog
          open={generateOpen}
          context={{ ...aiContext(profile, period.label), intro: profile.intro }}
          style={styleSample(doc)}
          editorEmpty={empty}
          onClose={() => setGenerateOpen(false)}
          onSpend={() => countAiUse("generate")}
          onApply={(report, mode) => {
            const current = docToReport(doc);
            editorRef.current?.setReport(
              mode === "replace"
                ? { intro: current.intro, sections: report.sections }
                : report.sections.reduce((merged, section) => mergeSection(merged, section, "add"), current),
            );
          }}
        />
      ) : null}

      {view === "preview" && preview ? (
        <>
          <PreviewPane
            bytes={preview.bytes}
            warnings={preview.warnings}
            stale={stale}
            busy={busy}
            onBack={backToEdit}
            onDownload={download}
            onRegenerate={generate}
          />
          {error ? <p className="error" role="alert">{error}</p> : null}
        </>
      ) : null}
    </main>
  );
}
