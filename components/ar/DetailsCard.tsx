"use client";

import { useId, useRef } from "react";
import type { Profile } from "@/lib/ar/draft";

type Props = {
  profile: Profile;
  open: boolean;
  importing: boolean;
  missingName: boolean;
  onOpen: (open: boolean) => void;
  onChange: (profile: Profile) => void;
  onImport: (file: File) => void;
};

const FIELDS: { key: keyof Profile; label: string; placeholder: string; autoComplete?: string }[] = [
  { key: "name", label: "Name", placeholder: "Marc Louie J. Asoy", autoComplete: "name" },
  { key: "position", label: "Position / SG", placeholder: "ITO II / SG 22" },
  { key: "project", label: "Project", placeholder: "National Government Portal" },
  { key: "bureau", label: "Bureau", placeholder: "Government Digital Transformation Bureau" },
  { key: "submittedTitle", label: "Your title (signature)", placeholder: "Information Technology Officer II", autoComplete: "organization-title" },
  { key: "approvedName", label: "Approved by", placeholder: "Ahmed Genesis F. Simon" },
  { key: "approvedTitle", label: "Approver's title", placeholder: "Supervising Director, NGP" },
];

export function DetailsCard({ profile, open, importing, missingName, onOpen, onChange, onImport }: Props) {
  const panelId = useId();
  const importInput = useRef<HTMLInputElement>(null);
  const summary = [profile.name, profile.position, profile.project].filter(Boolean).join(" · ");

  return (
    <section className="panel details" aria-labelledby={`${panelId}-title`}>
      <div className="details-head">
        <h2 id={`${panelId}-title`}>Your details</h2>
        {!open ? <p className="details-summary">{summary || "Not filled in yet"}</p> : null}
        <button className="ghost" type="button" aria-expanded={open} aria-controls={panelId} onClick={() => onOpen(!open)}>
          {open ? "Done" : "Edit"}
        </button>
      </div>
      <div id={panelId} hidden={!open}>
        <p className="note">Saved in this browser, so you only type them once. The signature boxes stay blank for signing.</p>
        <div className="details-grid">
          {FIELDS.map((field) => (
            <label key={field.key} className={`field${field.key === "name" && missingName ? " invalid" : ""}`}>
              <span className={field.key === "name" ? "req" : undefined}>{field.label}</span>
              <input
                value={profile[field.key]}
                placeholder={field.placeholder}
                autoComplete={field.autoComplete ?? "off"}
                aria-invalid={field.key === "name" && missingName ? true : undefined}
                onChange={(event) => onChange({ ...profile, [field.key]: event.target.value })}
              />
            </label>
          ))}
          <label className="field details-wide">
            <span>Opening line</span>
            <input value={profile.intro} onChange={(event) => onChange({ ...profile, intro: event.target.value })} />
          </label>
        </div>
        <div className="actions">
          <button className="ghost" type="button" disabled={importing} onClick={() => importInput.current?.click()}>
            {importing ? "Reading…" : "Import from a previous AR"}
          </button>
          <span className="note" style={{ margin: 0 }}>Fills these details from an old AR PDF or photo.</span>
          <input
            ref={importInput}
            className="visually-hidden"
            type="file"
            accept="application/pdf,image/*"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) onImport(file);
            }}
          />
        </div>
      </div>
    </section>
  );
}
