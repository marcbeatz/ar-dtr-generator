import type { JSONContent } from "@tiptap/core";
import type { Period } from "../dtr/types";
import { dehydrate } from "./document";

export const PROFILE_KEY = "ar:profile";
export const DRAFT_KEY = "ar:draft";
export const DEFAULT_INTRO = "Handled development systems testing of the following features identified in eGov systems:";

export type Profile = {
  name: string;
  position: string;
  project: string;
  bureau: string;
  submittedTitle: string;
  approvedName: string;
  approvedTitle: string;
  intro: string;
};

export type Draft = { doc: JSONContent; period: Period };

/** Pre-filled for everyone; still editable. */
const DEFAULTS: Profile = {
  name: "",
  position: "ITO II / SG 22",
  project: "National Government Portal",
  bureau: "Government Digital Transformation Bureau",
  submittedTitle: "",
  approvedName: "Ahmed Genesis F. Simon",
  approvedTitle: "Supervising Director, NGP",
  intro: DEFAULT_INTRO,
};

export const PROFILE_LABELS: Record<keyof Profile, string> = {
  name: "Pangalan",
  position: "Posisyon / SG",
  project: "Proyekto",
  bureau: "Bureau",
  submittedTitle: "Titulo mo (sa pirma)",
  approvedName: "Inaprubahan ni",
  approvedTitle: "Titulo ng mag-aapruba",
  intro: "Pambungad na linya",
};

export function emptyProfile(): Profile {
  return { ...DEFAULTS };
}

/** Every field is required; returns the blank ones in form order. */
export function missingFields(profile: Profile): (keyof Profile)[] {
  return (Object.keys(PROFILE_LABELS) as (keyof Profile)[]).filter((key) => !profile[key].trim());
}

function read<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the draft stays in memory for this visit.
  }
}

export function loadProfile(): Profile {
  const stored = read<Partial<Profile>>(PROFILE_KEY) ?? {};
  const profile = emptyProfile();
  for (const key of Object.keys(profile) as (keyof Profile)[]) {
    const value = stored[key];
    if (typeof value === "string" && value.trim()) profile[key] = value;
  }
  return profile;
}

export function saveProfile(profile: Profile): void {
  write(PROFILE_KEY, profile);
}

export function loadDraft(): Draft | null {
  const draft = read<Draft>(DRAFT_KEY);
  return draft?.doc && draft.period ? draft : null;
}

export function saveDraft(draft: Draft): void {
  write(DRAFT_KEY, { doc: dehydrate(draft.doc), period: draft.period });
}

export function clearDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Nothing to clear.
  }
}

/** Changes whenever anything printed on the report changes. */
export function fingerprint(profile: Profile, draft: Draft): string {
  return JSON.stringify([profile, draft.period.label, dehydrate(draft.doc)]);
}
