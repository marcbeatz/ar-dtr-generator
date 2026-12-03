"use client";

import { useEffect, useId, useRef, useState } from "react";
import { sectionFromCommits } from "@/lib/ar/arrange";
import type { ReportSection } from "@/lib/ar/report";

const PROJECT_KEY = "ar:commit-project";

type Props = {
  open: boolean;
  existingHeadings: string[];
  onClose: () => void;
  onInsert: (section: ReportSection, mode: "replace" | "add") => void;
};

export function CommitDialog({ open, existingHeadings, onClose, onInsert }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [project, setProject] = useState("");
  const [commits, setCommits] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) {
      setProject(window.localStorage.getItem(PROJECT_KEY) ?? "");
      setError("");
      node.showModal();
    }
    if (!open && node.open) node.close();
  }, [open]);

  const heading = project.trim();
  const existing = existingHeadings.find((entry) => entry.trim().toLowerCase() === heading.toLowerCase() && heading);

  function submit(mode: "replace" | "add") {
    const section = sectionFromCommits(commits, heading);
    if (!section.bullets.length) {
      setError("No commits found. Paste at least one commit subject.");
      return;
    }
    window.localStorage.setItem(PROJECT_KEY, heading);
    onInsert(section, mode);
    setCommits("");
    onClose();
  }

  return (
    <dialog ref={dialog} className="commit-dialog" aria-labelledby={titleId} onCancel={onClose} onClose={onClose}>
      <form
        method="dialog"
        onSubmit={(event) => {
          event.preventDefault();
          submit(existing ? "replace" : "add");
        }}
      >
        <h2 id={titleId}>Paste commits from Notes</h2>
        <p className="note">Each subject becomes a bullet and its body lines become sub-bullets.</p>
        <label className="field">
          <span>Project heading</span>
          <input value={project} placeholder="eFPS" onChange={(event) => setProject(event.target.value)} />
        </label>
        <label className="field" style={{ marginTop: 12 }}>
          <span>Commits</span>
          <textarea
            value={commits}
            required
            placeholder={"Require the quarter and third-party provider details.\n\nFilers must select a quarter before they can continue."}
            onChange={(event) => {
              setCommits(event.target.value);
              setError("");
            }}
          />
        </label>
        {error ? <p className="error" role="alert">{error}</p> : null}
        <div className="actions">
          {existing ? (
            <>
              <button className="primary" type="submit">Replace {existing} bullets</button>
              <button className="ghost" type="button" onClick={() => submit("add")}>Add to {existing}</button>
            </>
          ) : (
            <button className="primary" type="submit">Insert section</button>
          )}
          <button className="ghost" type="button" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </dialog>
  );
}
