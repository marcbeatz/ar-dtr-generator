const UNREACHABLE = "Hindi maabot ang AI. Subukan ulit.";

/** Posts to an AI route; throws an Error carrying the message to show the user. */
export async function postAi<T>(url: "/api/ar/polish" | "/api/ar/generate", body: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error(UNREACHABLE);
  }
  const json = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(json.error ?? UNREACHABLE);
  return json;
}
