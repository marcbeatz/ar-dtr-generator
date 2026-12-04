"use server";

import { cookies } from "next/headers";
import {
  GATE_COOKIE,
  GATE_COOKIE_OPTIONS,
  LEGACY_COOKIE,
  createSessionToken,
  passwordMatches,
  verifySessionToken,
} from "@/lib/gate";

export async function isAuthenticated() {
  const store = await cookies();
  return verifySessionToken(store.get(GATE_COOKIE)?.value);
}

export async function unlockSite(password: string) {
  if (typeof password !== "string" || !(await passwordMatches(password))) return false;
  const store = await cookies();
  store.delete(LEGACY_COOKIE);
  store.set(GATE_COOKIE, await createSessionToken(), GATE_COOKIE_OPTIONS);
  return true;
}
