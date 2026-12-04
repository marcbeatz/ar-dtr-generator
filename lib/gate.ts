// Runs in middleware (Edge) and on the server, so it only uses Web Crypto.

const SECURE = process.env.NODE_ENV === "production";

/** `__Host-` makes the browser refuse the cookie unless it is Secure, host-only and path=/. */
export const GATE_COOKIE = SECURE ? "__Host-ar_dtr_session" : "ar_dtr_session";
/** The old cookie held the password itself; it is cleared wherever it is seen. */
export const LEGACY_COOKIE = "ar_dtr_auth";
export const GATE_MAX_AGE = 60 * 60 * 24;

export const GATE_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: SECURE,
  path: "/",
  maxAge: GATE_MAX_AGE,
} as const;

const encoder = new TextEncoder();

function expectedPassword() {
  return process.env.SITE_PASSWORD ?? "";
}

/**
 * Sessions are signed with AUTH_SECRET and the password together: changing
 * either one signs everyone out. Without AUTH_SECRET a stolen cookie could be
 * used to guess the password offline, so set it in production.
 */
function signingKey() {
  const material = `ar-dtr-session\0${process.env.AUTH_SECRET ?? ""}\0${expectedPassword()}`;
  return crypto.subtle.importKey("raw", encoder.encode(material), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

function toBase64Url(bytes: ArrayBuffer) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function digest(text: string) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text)));
}

/** Compares fixed-length hashes so neither timing nor length gives the password away. */
export async function passwordMatches(password: string) {
  const [given, expected] = await Promise.all([digest(password), digest(expectedPassword())]);
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given[i] ^ expected[i];
  return diff === 0;
}

/** `<expires-at-ms>.<nonce>.<signature>`: says who may enter and until when, never the password. */
export async function createSessionToken(now = Date.now()) {
  const nonce = toBase64Url(crypto.getRandomValues(new Uint8Array(16)).buffer);
  const body = `${now + GATE_MAX_AGE * 1000}.${nonce}`;
  const signature = await crypto.subtle.sign("HMAC", await signingKey(), encoder.encode(body));
  return `${body}.${toBase64Url(signature)}`;
}

export async function verifySessionToken(token: string | undefined, now = Date.now()) {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [expires, nonce, signature] = parts;
  if (!/^\d+$/.test(expires) || Number(expires) <= now) return false;
  const bytes = fromBase64Url(signature);
  if (!bytes) return false;
  // subtle.verify compares in constant time.
  return crypto.subtle.verify("HMAC", await signingKey(), bytes, encoder.encode(`${expires}.${nonce}`));
}
