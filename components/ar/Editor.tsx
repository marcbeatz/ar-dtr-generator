"use client";

import { useEffect, useImperativeHandle, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { Extension, type Editor as TiptapEditor, type JSONContent } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { Placeholder } from "@tiptap/extensions";
import { mergeSection } from "@/lib/ar/arrange";
import { docToReport, hydrate, reportToDoc } from "@/lib/ar/document";
import { ACCEPTED, compressImage, saveImage } from "@/lib/ar/images";
import { foreignImageCount, pastesAsImages } from "@/lib/ar/paste";
import type { Report, ReportSection } from "@/lib/ar/report";
import { CommitDialog } from "./CommitDialog";

export type EditorHandle = {
  setDoc: (doc: JSONContent) => void;
  isEmpty: () => boolean;
  /** Replaces the content with a report, keeping screenshots shown; Bawiin undoes it. */
  setReport: (report: Report) => void;
};

type Props = {
  ref?: Ref<EditorHandle>;
  initial: JSONContent | null;
  onChange: (doc: JSONContent) => void;
  onAiGenerate: () => void;
  /** Generates left today; the button is off at 0. */
  aiGenerateLeft: number;
};

const MAX_DEPTH = 2;

function listDepth(editor: TiptapEditor) {
  const { $from } = editor.state.selection;
  let depth = 0;
  for (let level = $from.depth; level > 0; level -= 1) {
    if ($from.node(level).type.name === "listItem") depth += 1;
  }
  return depth;
}

// The PDF draws two bullet levels, so Tab stops nesting at the second.
const DepthLimit = Extension.create({
  name: "depthLimit",
  priority: 1000,
  addKeyboardShortcuts() {
    return { Tab: () => listDepth(this.editor) >= MAX_DEPTH };
  },
});

// Only screenshots stored by this editor (they carry data-id) are kept. Images
// pasted from web pages or Google Docs could not be printed, so they are left
// out at paste time and the user is told, instead of vanishing from the PDF.
const Screenshot = Image.extend({
  parseHTML() {
    return [{ tag: "img[data-id]" }];
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      id: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-id"),
        renderHTML: (attributes) => (attributes.id ? { "data-id": attributes.id } : {}),
      },
    };
  },
}).configure({ inline: false, allowBase64: false, HTMLAttributes: { alt: "Screenshot" } });

// Images go after what is selected, never in place of it: after a selected
// image, or after the line the cursor is on, so text is never split or lost.
function insertionPoint(editor: TiptapEditor, dropped?: number) {
  const { selection, doc } = editor.state;
  if (dropped === undefined && selection instanceof NodeSelection) return selection.to;
  const $at = dropped === undefined ? selection.$to : doc.resolve(dropped);
  return $at.parent.isTextblock && $at.depth > 0 ? $at.after($at.depth) : $at.pos;
}

function imageSources(doc: JSONContent) {
  const sources = new Map<string, string>();
  const walk = (node: JSONContent) => {
    if (node.type === "image" && typeof node.attrs?.id === "string" && typeof node.attrs?.src === "string") {
      sources.set(node.attrs.id, node.attrs.src);
    }
    node.content?.forEach(walk);
  };
  walk(doc);
  return sources;
}

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? "⌘" : "Ctrl+";
const SHIFT = isMac ? "⇧" : "Shift+";
const ALT = isMac ? "⌥" : "Alt+";

export function Editor({ ref, initial, onChange, onAiGenerate, aiGenerateLeft }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const [commitsOpen, setCommitsOpen] = useState(false);
  const [problem, setProblem] = useState("");
  const [status, setStatus] = useState("");
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        bold: false,
        italic: false,
        strike: false,
        underline: false,
        code: false,
        codeBlock: false,
        blockquote: false,
        horizontalRule: false,
        orderedList: false,
        link: false,
        heading: { levels: [2] },
      }),
      Screenshot,
      DepthLimit,
      Placeholder.configure({ placeholder: "Maglagay ng section tulad ng eFPS, tapos ilista ang mga ginawa mo. Kahit 'yung maliliit." }),
    ],
    content: initial ?? undefined,
    editorProps: {
      attributes: { class: "editor-body", "aria-label": "Mga nagawa", "aria-multiline": "true", role: "textbox" },
      handlePaste: (_view, event) => {
        const data = event.clipboardData;
        const files = imagesFrom(data?.files);
        const html = data?.getData("text/html") ?? "";
        if (pastesAsImages({ text: data?.getData("text/plain") ?? "", html, files: files.length })) {
          event.preventDefault();
          void addImages(files);
          return true;
        }
        warnForeign(html);
        return false;
      },
      handleDrop: (view, event, _slice, moved) => {
        const files = imagesFrom(event.dataTransfer?.files);
        if (!moved && !files.length) warnForeign(event.dataTransfer?.getData("text/html") ?? "");
        if (moved || !files.length) return false;
        event.preventDefault();
        const spot = view.posAtCoords({ left: event.clientX, top: event.clientY });
        void addImages(files, spot?.pos);
        return true;
      },
    },
    onUpdate: ({ editor: current }) => onChangeRef.current(current.getJSON()),
  });

  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      heading: current?.isActive("heading", { level: 2 }) ?? false,
      list: current?.isActive("bulletList") ?? false,
      canIndent: current ? listDepth(current) > 0 && listDepth(current) < MAX_DEPTH && current.can().sinkListItem("listItem") : false,
      canOutdent: current ? current.can().liftListItem("listItem") : false,
      canUndo: current?.can().undo() ?? false,
      canRedo: current?.can().redo() ?? false,
    }),
  });

  // Rebuilding the doc from a report drops image src, so it is put back by id.
  function showReport(report: Report) {
    if (!editor) return;
    const sources = imageSources(editor.getJSON());
    editor.chain().focus().setContent(hydrate(reportToDoc(report), (id) => sources.get(id)), { emitUpdate: true }).run();
  }

  useImperativeHandle(ref, () => ({
    setDoc: (doc) => editor?.chain().setContent(doc, { emitUpdate: true }).run(),
    isEmpty: () => editor?.isEmpty ?? true,
    setReport: showReport,
  }), [editor]);

  // Clears the image error after a while so it does not linger over later work.
  useEffect(() => {
    if (!problem) return;
    const timer = window.setTimeout(() => setProblem(""), 8000);
    return () => window.clearTimeout(timer);
  }, [problem]);

  function warnForeign(html: string) {
    const count = foreignImageCount(html);
    if (count) {
      setProblem(
        `${count === 1 ? "Ang larawang" : `Ang ${count} larawang`} kinopya mula sa ibang page ay hindi maitatabi. I-save muna bilang file tapos idagdag gamit ang Larawan.`,
      );
    }
  }

  function imagesFrom(list: FileList | null | undefined) {
    return Array.from(list ?? []).filter((file) => file.type.startsWith("image/") || /\.(heic|heif)$/i.test(file.name));
  }

  async function addImages(files: File[], position?: number) {
    if (!editor) return;
    setProblem("");
    setStatus(files.length > 1 ? `Idinadagdag ang ${files.length} larawan…` : "Idinadagdag ang larawan…");
    const rejected: string[] = [];
    let at = position;
    for (const file of files) {
      try {
        if (!ACCEPTED.includes(file.type)) throw new Error("unsupported");
        const blob = await compressImage(file);
        const id = crypto.randomUUID();
        await saveImage(id, blob);
        const node = { type: "image", attrs: { id, src: URL.createObjectURL(blob) } };
        editor.chain().focus().insertContentAt(insertionPoint(editor, at), node).run();
        at = undefined;
      } catch {
        rejected.push(file.name);
      }
    }
    setStatus("");
    if (rejected.length) setProblem(`Hindi maidagdag ang ${rejected.join(", ")}. PNG, JPEG o WebP lang ang tanggap (ang HEIC ng iPhone, i-convert muna, sosyal kasi).`);
  }

  function insertSection(section: ReportSection, mode: "replace" | "add") {
    if (!editor) return;
    showReport(mergeSection(docToReport(editor.getJSON()), section, mode));
  }

  // Arrow keys move between toolbar buttons; Tab leaves the toolbar.
  function onToolbarKey(event: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const buttons = Array.from(toolbar.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
    event.preventDefault();
  }

  const headings = editor ? docToReport(editor.getJSON()).sections.map((section) => section.heading).filter(Boolean) : [];
  const run = (action: (chain: ReturnType<TiptapEditor["chain"]>) => ReturnType<TiptapEditor["chain"]>) => {
    if (editor) action(editor.chain().focus()).run();
  };

  return (
    <div className="editor">
      <div
        className="toolbar"
        role="toolbar"
        aria-label="Pag-format"
        ref={toolbar}
        onKeyDown={onToolbarKey}
        // A mouse click on a tool keeps focus and the selection in the text, so
        // typing straight after it never lands on the button.
        onMouseDown={(event) => {
          if ((event.target as HTMLElement).closest("button")) event.preventDefault();
        }}
      >
        <button type="button" aria-label="Heading ng section" title={`Heading ng section (${MOD}${ALT}2)`} aria-pressed={state?.heading ?? false} onClick={() => run((chain) => chain.toggleHeading({ level: 2 }))}>
          H
        </button>
        <button type="button" aria-label="Listahan" title={`Listahan (${MOD}${SHIFT}8)`} aria-pressed={state?.list ?? false} onClick={() => run((chain) => chain.toggleBulletList())}>
          • Listahan
        </button>
        <button type="button" aria-label="Usog pakanan" title="Usog pakanan (Tab)" disabled={!state?.canIndent} onClick={() => run((chain) => chain.sinkListItem("listItem"))}>
          Usog →
        </button>
        <button type="button" aria-label="Usog pakaliwa" title={`Usog pakaliwa (${SHIFT}Tab)`} disabled={!state?.canOutdent} onClick={() => run((chain) => chain.liftListItem("listItem"))}>
          ← Usog
        </button>
        <span className="toolbar-gap" aria-hidden="true" />
        <button type="button" aria-label="Magdagdag ng larawan" title="Magdagdag ng larawan (o i-paste / i-drop dito)" onClick={() => fileInput.current?.click()}>
          Larawan
        </button>
        <button type="button" aria-label="I-paste ang commits" title="I-paste ang commits mula sa Notes" onClick={() => setCommitsOpen(true)}>
          I-paste ang commits
        </button>
        <button
          type="button"
          aria-label="Gawin ng AI"
          title={aiGenerateLeft ? `Gawin ng AI (${aiGenerateLeft} na lang ngayong araw)` : "Gawin ng AI (ubos na ngayong araw, balik ka bukas)"}
          disabled={aiGenerateLeft === 0}
          onClick={onAiGenerate}
        >
          Gawin ng AI
        </button>
        <span className="toolbar-gap" aria-hidden="true" />
        <button type="button" aria-label="Bawiin" title={`Bawiin (${MOD}Z)`} disabled={!state?.canUndo} onClick={() => run((chain) => chain.undo())}>
          Bawiin
        </button>
        <button type="button" aria-label="Ibalik" title={`Ibalik (${MOD}${SHIFT}Z)`} disabled={!state?.canRedo} onClick={() => run((chain) => chain.redo())}>
          Ibalik
        </button>
      </div>
      <input
        ref={fileInput}
        className="visually-hidden"
        type="file"
        multiple
        accept={ACCEPTED.join(",")}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length) void addImages(files);
        }}
      />
      <p className="editor-status" role="status" aria-live="polite">{status}</p>
      {problem ? <p className="error editor-problem" role="alert">{problem}</p> : null}
      <EditorContent editor={editor} />
      <CommitDialog open={commitsOpen} existingHeadings={headings} onClose={() => setCommitsOpen(false)} onInsert={insertSection} />
    </div>
  );
}
