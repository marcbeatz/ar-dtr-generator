"use client";

import { useEffect, useId, useRef, useState } from "react";
import { bulletsForPolish, type AiContext, type PolishBullet, type PolishedBullet } from "@/lib/ar/ai";
import { postAi } from "@/lib/ar/ai-client";
import type { Report } from "@/lib/ar/report";
import { AiReview, type ReviewSection } from "./AiReview";

type Props = {
  open: boolean;
  report: Report;
  context: AiContext;
  onClose: () => void;
  /** Called once when a result arrives; that is what counts toward the daily cap. */
  onSpend: () => void;
  onApply: (polished: PolishedBullet[]) => void;
};

type State = { kind: "loading" } | { kind: "review"; sent: PolishBullet[]; bullets: PolishedBullet[] } | { kind: "error"; message: string };

function reviewOf(sent: PolishBullet[], bullets: PolishedBullet[]): ReviewSection[] {
  const byId = new Map(bullets.map((bullet) => [bullet.id, bullet]));
  const sections: ReviewSection[] = [];
  for (const bullet of sent) {
    let section = sections[sections.length - 1];
    if (!section || section.heading !== bullet.section) {
      section = { heading: bullet.section, bullets: [] };
      sections.push(section);
    }
    const after = byId.get(bullet.id);
    if (after) section.bullets.push({ before: { text: bullet.text, children: bullet.children }, after });
  }
  return sections;
}

export function PolishDialog({ open, report, context, onClose, onSpend, onApply }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const request = useRef(0);
  const [state, setState] = useState<State>({ kind: "loading" });

  async function polish() {
    const id = ++request.current;
    const sent = bulletsForPolish(report);
    setState({ kind: "loading" });
    try {
      const { bullets } = await postAi<{ bullets: PolishedBullet[] }>("/api/ar/polish", { context, bullets: sent });
      if (id !== request.current) return;
      onSpend();
      setState({ kind: "review", sent, bullets });
    } catch (error) {
      if (id !== request.current) return;
      setState({ kind: "error", message: error instanceof Error ? error.message : "Hindi maabot ang AI. Subukan ulit." });
    }
  }

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) {
      node.showModal();
      void polish();
    }
    if (!open && node.open) node.close();
    // Only opening starts a request; the report is read at that moment.
  }, [open]);

  function close() {
    request.current += 1; // a late answer is ignored
    onClose();
  }

  return (
    <dialog ref={dialog} className="commit-dialog ai-dialog" aria-labelledby={titleId} onCancel={close} onClose={close}>
      <h2 id={titleId}>Pagandahin (AI)</h2>
      {state.kind === "loading" ? (
        <p className="note" role="status">Pinapaganda… Saglit lang, nag-iisip pa ang AI.</p>
      ) : null}
      {state.kind === "error" ? (
        <>
          <p className="error" role="alert">{state.message}</p>
          <div className="actions">
            <button className="primary" type="button" onClick={() => void polish()}>Subukan ulit</button>
            <button className="ghost" type="button" onClick={close}>Huwag na</button>
          </div>
        </>
      ) : null}
      {state.kind === "review" ? (
        <>
          <p className="note">Basahin muna. Ikaw ang pipirma rito, hindi ang AI.</p>
          <AiReview sections={reviewOf(state.sent, state.bullets)} />
          <div className="actions">
            <button
              className="primary"
              type="button"
              onClick={() => {
                onApply(state.bullets);
                close();
              }}
            >
              Gamitin ito
            </button>
            <button className="ghost" type="button" onClick={close}>Huwag na</button>
          </div>
        </>
      ) : null}
    </dialog>
  );
}
