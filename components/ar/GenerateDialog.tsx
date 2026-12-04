"use client";

import { useEffect, useId, useRef, useState } from "react";
import { draftToReport, generateTooLong, MAX_FOLLOWUPS, splitProjects, type GenerateRequest, type GenerateResponse, type Turn } from "@/lib/ar/ai";
import { postAi } from "@/lib/ar/ai-client";
import type { Report } from "@/lib/ar/report";
import { AiReview } from "./AiReview";

type Props = {
  open: boolean;
  context: GenerateRequest["context"];
  style: string[];
  editorEmpty: boolean;
  onClose: () => void;
  /** Called once when the finished draft arrives; that is what counts toward the daily cap. */
  onSpend: () => void;
  onApply: (report: Report, mode: "replace" | "add") => void;
};

type Step =
  | { kind: "projects" }
  | { kind: "notes" }
  | { kind: "thinking" }
  | { kind: "question"; question: string }
  | { kind: "review"; report: Report }
  | { kind: "error"; message: string; retry: { turns: Turn[]; finish: boolean } };

export function GenerateDialog({ open, context, style, editorEmpty, onClose, onSpend, onApply }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const request = useRef(0);
  const [step, setStep] = useState<Step>({ kind: "projects" });
  const [projectText, setProjectText] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [turns, setTurns] = useState<Turn[]>([]);
  const [answer, setAnswer] = useState("");

  const projects = splitProjects(projectText);
  const typedSomething = Boolean(projectText.trim() || answer.trim() || turns.length || Object.values(notes).some((text) => text.trim()));

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) {
      request.current += 1;
      setStep({ kind: "projects" });
      setProjectText("");
      setNotes({});
      setTurns([]);
      setAnswer("");
      node.showModal();
    }
    if (!open && node.open) node.close();
  }, [open]);

  function close() {
    request.current += 1; // a late answer is ignored
    onClose();
  }

  // Escape and every close button ask first once something was typed, since
  // the interview is not saved anywhere.
  function askToClose() {
    if (step.kind !== "review" && typedSomething && !window.confirm("Mawawala ang mga sagot mo. Isara na?")) return;
    close();
  }

  async function send(nextTurns: Turn[], finish: boolean) {
    const id = ++request.current;
    setTurns(nextTurns);
    setAnswer("");
    setStep({ kind: "thinking" });
    const body: GenerateRequest = {
      context,
      projects,
      notes: projects.map((project) => ({ project, text: notes[project] ?? "" })),
      turns: nextTurns,
      finish,
      style,
    };
    if (generateTooLong(body)) {
      setStep({ kind: "error", message: "Masyadong mahaba ang laman. Bawasan muna ang notes o mga sagot tapos subukan ulit.", retry: { turns: nextTurns, finish } });
      return;
    }
    try {
      const result = await postAi<GenerateResponse>("/api/ar/generate", body);
      if (id !== request.current) return;
      if ("question" in result) {
        setStep({ kind: "question", question: result.question });
      } else {
        onSpend();
        setStep({ kind: "review", report: draftToReport(result.report, context.intro) });
      }
    } catch (error) {
      if (id !== request.current) return;
      setStep({ kind: "error", message: error instanceof Error ? error.message : "Hindi maabot ang AI. Subukan ulit.", retry: { turns: nextTurns, finish } });
    }
  }

  // From an error, back to where the failed request came from, with what was
  // typed still there, so notes or an answer can be shortened.
  function goBack(sentTurns: Turn[]) {
    const last = sentTurns[sentTurns.length - 1];
    if (!last) {
      setStep({ kind: "notes" });
      return;
    }
    setTurns(sentTurns.slice(0, -1));
    setAnswer(last.answer ?? "");
    setStep({ kind: "question", question: last.question });
  }

  function apply(report: Report, mode: "replace" | "add") {
    onApply(report, mode);
    close();
  }

  const counter =
    step.kind === "projects" ? "Hakbang 1" : step.kind === "notes" ? "Hakbang 2" : step.kind === "question" ? `${turns.length + 1} / ${MAX_FOLLOWUPS}` : null;

  return (
    <dialog
      ref={dialog}
      className="commit-dialog ai-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        askToClose();
      }}
      onClose={() => {
        if (open) close();
      }}
    >
      {counter ? <p className="ai-step">{counter}</p> : null}
      <h2 id={titleId}>Gawin ng AI</h2>

      {step.kind === "projects" ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (projects.length) setStep({ kind: "notes" });
          }}
        >
          <label className="field">
            <span>Anong project ang hawak mo ngayong cutoff?</span>
            <textarea value={projectText} autoFocus placeholder="Isa bawat linya, o paghiwalayin ng comma" onChange={(event) => setProjectText(event.target.value)} />
          </label>
          <div className="actions">
            <button className="primary" type="submit" disabled={!projects.length}>Susunod →</button>
            <button className="ghost" type="button" onClick={askToClose}>Huwag na</button>
          </div>
        </form>
      ) : null}

      {step.kind === "notes" ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void send([], false);
          }}
        >
          <p className="note">I-paste ang commits, ticket titles, o kahit anong naaalala mo. Kahit magulo, ayos lang.</p>
          <div className="ai-notes">
            {projects.map((project, index) => (
              <label className="field" key={project}>
                <span>Ano&apos;ng ginawa mo sa {project}?</span>
                <textarea
                  value={notes[project] ?? ""}
                  autoFocus={index === 0}
                  onChange={(event) => setNotes((current) => ({ ...current, [project]: event.target.value }))}
                />
              </label>
            ))}
          </div>
          <div className="actions">
            <button className="primary" type="submit">Susunod →</button>
            <button className="ghost" type="button" onClick={() => void send([], true)}>Gawin na</button>
            <button className="ghost" type="button" onClick={() => setStep({ kind: "projects" })}>← Bumalik</button>
          </div>
        </form>
      ) : null}

      {step.kind === "thinking" ? (
        <p className="note" role="status">Nag-iisip ang AI… Saglit lang.</p>
      ) : null}

      {step.kind === "question" ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void send([...turns, { question: step.question, answer: answer.trim() || null }], false);
          }}
        >
          <p className="ai-question">{step.question}</p>
          <label className="field">
            <span>Sagot mo</span>
            <textarea value={answer} autoFocus onChange={(event) => setAnswer(event.target.value)} />
          </label>
          <div className="actions">
            <button className="primary" type="submit" disabled={!answer.trim()}>Sagot →</button>
            <button className="ghost" type="button" onClick={() => void send([...turns, { question: step.question, answer: null }], false)}>Laktawan</button>
            <button
              className="ghost"
              type="button"
              onClick={() => void send([...turns, { question: step.question, answer: answer.trim() || null }], true)}
            >
              Gawin na
            </button>
          </div>
        </form>
      ) : null}

      {step.kind === "review" ? (
        <>
          <p className="note">Basahin muna. May mga detalyeng idinagdag ang AI, kaya siguraduhing totoo bago pirmahan.</p>
          <AiReview
            sections={step.report.sections.map((section) => ({
              heading: section.heading,
              bullets: section.bullets.map((bullet) => ({ after: { text: bullet.text, children: bullet.children } })),
            }))}
          />
          <div className="actions">
            {editorEmpty ? (
              // "add" on an editor without text still keeps any screenshots and headings already there.
              <button className="primary" type="button" onClick={() => apply(step.report, "add")}>Gamitin ito</button>
            ) : (
              <>
                <button className="primary" type="button" onClick={() => apply(step.report, "replace")}>Palitan lahat</button>
                <button className="ghost" type="button" onClick={() => apply(step.report, "add")}>Idagdag</button>
              </>
            )}
            <button className="ghost" type="button" onClick={close}>Huwag na</button>
          </div>
        </>
      ) : null}

      {step.kind === "error" ? (
        <>
          <p className="error" role="alert">{step.message}</p>
          <div className="actions">
            <button className="primary" type="button" onClick={() => void send(step.retry.turns, step.retry.finish)}>Subukan ulit</button>
            <button className="ghost" type="button" onClick={() => goBack(step.retry.turns)}>← Bumalik</button>
            <button className="ghost" type="button" onClick={askToClose}>Huwag na</button>
          </div>
        </>
      ) : null}
    </dialog>
  );
}
