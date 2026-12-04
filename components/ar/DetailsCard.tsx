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
  { key: "name", label: "Pangalan", placeholder: "Marc Louie J. Asoy", autoComplete: "name" },
  { key: "position", label: "Posisyon / SG", placeholder: "ITO II / SG 22" },
  { key: "project", label: "Proyekto", placeholder: "National Government Portal" },
  { key: "bureau", label: "Bureau", placeholder: "Government Digital Transformation Bureau" },
  { key: "submittedTitle", label: "Titulo mo (sa pirma)", placeholder: "Information Technology Officer II", autoComplete: "organization-title" },
  { key: "approvedName", label: "Inaprubahan ni", placeholder: "Ahmed Genesis F. Simon" },
  { key: "approvedTitle", label: "Titulo ng mag-aapruba", placeholder: "Supervising Director, NGP" },
];

export function DetailsCard({ profile, open, importing, missingName, onOpen, onChange, onImport }: Props) {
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
            <span>Pambungad na linya</span>
            <input value={profile.intro} onChange={(event) => onChange({ ...profile, intro: event.target.value })} />
          </label>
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
