"use client";

import { useId, useRef } from "react";
import { DEFAULT_INTRO, PROFILE_LABELS, type Profile } from "@/lib/ar/draft";

type Props = {
  profile: Profile;
  open: boolean;
  importing: boolean;
  missing: (keyof Profile)[];
  onOpen: (open: boolean) => void;
  onChange: (profile: Profile) => void;
  onImport: (file: File) => void;
};

const FIELDS: { key: keyof Profile; example: string; autoComplete?: string; wide?: boolean }[] = [
  { key: "name", example: "Juan A. Dela Cruz", autoComplete: "name" },
  { key: "position", example: "ITO II / SG 22" },
  { key: "project", example: "National Government Portal" },
  { key: "bureau", example: "Government Digital Transformation Bureau" },
  { key: "submittedTitle", example: "Information Technology Officer II", autoComplete: "organization-title" },
  { key: "approvedName", example: "Ahmed Genesis F. Simon" },
  { key: "approvedTitle", example: "Supervising Director, NGP" },
  { key: "intro", example: DEFAULT_INTRO, wide: true },
];

export function DetailsCard({ profile, open, importing, missing, onOpen, onChange, onImport }: Props) {
  const panelId = useId();
  const importInput = useRef<HTMLInputElement>(null);
  const summary = [profile.name, profile.position, profile.project].filter(Boolean).join(" · ");

  return (
    <section className="panel details" aria-labelledby={`${panelId}-title`}>
      <div className="details-head">
        <h2 id={`${panelId}-title`}>Mga detalye mo</h2>
        {!open ? <p className="details-summary">{summary || "Wala pang laman, parang wallet bago mag-sweldo"}</p> : null}
        <button className="ghost" type="button" aria-expanded={open} aria-controls={panelId} onClick={() => onOpen(!open)}>
          {open ? "Tapos na" : "I-edit"}
        </button>
      </div>
      <div id={panelId} hidden={!open}>
        <p className="note">Naka-save sa browser na 'to, kaya isang beses mo lang ita-type. Blangko ang pirma, ikaw na bahala doon.</p>
        <div className="details-grid">
          {FIELDS.map((field) => {
            const invalid = missing.includes(field.key);
            return (
              <label key={field.key} className={`field${field.wide ? " details-wide" : ""}${invalid ? " invalid" : ""}`}>
                <span className="req">{PROFILE_LABELS[field.key]}</span>
                <input
                  value={profile[field.key]}
                  placeholder={`Ex. ${field.example}`}
                  autoComplete={field.autoComplete ?? "off"}
                  required
                  aria-invalid={invalid ? true : undefined}
                  onChange={(event) => onChange({ ...profile, [field.key]: event.target.value })}
                />
              </label>
            );
          })}
        </div>
        <div className="actions">
          <button className="ghost" type="button" disabled={importing} onClick={() => importInput.current?.click()}>
            {importing ? "Binabasa…" : "Kunin mula sa lumang AR"}
          </button>
          <span className="note" style={{ margin: 0 }}>Pupunuin ang mga detalye mula sa lumang AR na PDF o litrato. Recycle is life.</span>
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
