// A per-browser daily cap on AI use. It keeps honest users from spending the
// shared free Gemini quota by accident; clearing site data resets it, which is
// accepted because only password holders reach the site.

export type AiKind = "polish" | "generate";
export type Usage = { day: string; polish: number; generate: number };

export const DAILY_LIMIT = 5;
export const USAGE_KEY = "ar:ai-usage";

const MANILA = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" });

/** The calendar day in the Philippines, as YYYY-MM-DD. */
export function manilaDay(now: Date): string {
  return MANILA.format(now);
}

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

/** Today's usage from whatever was stored; a new day or bad data counts as nothing used. */
export function usageFrom(stored: unknown, now: Date): Usage {
  const day = manilaDay(now);
  if (typeof stored === "object" && stored !== null) {
    const { day: storedDay, polish, generate } = stored as Record<string, unknown>;
    if (storedDay === day && isCount(polish) && isCount(generate)) return { day, polish, generate };
  }
  return { day, polish: 0, generate: 0 };
}

export function left(usage: Usage, kind: AiKind): number {
  return Math.max(0, DAILY_LIMIT - usage[kind]);
}

export function spent(usage: Usage, kind: AiKind): Usage {
  return { ...usage, [kind]: usage[kind] + 1 };
}

function load(now: Date): Usage {
  try {
    const raw = window.localStorage.getItem(USAGE_KEY);
    return usageFrom(raw ? JSON.parse(raw) : null, now);
  } catch {
    return usageFrom(null, now);
  }
}

export function remaining(kind: AiKind, now = new Date()): number {
  return left(load(now), kind);
}

export function spend(kind: AiKind, now = new Date()): void {
  try {
    window.localStorage.setItem(USAGE_KEY, JSON.stringify(spent(load(now), kind)));
  } catch {
    // Storage blocked: the cap cannot be kept this visit.
  }
}
