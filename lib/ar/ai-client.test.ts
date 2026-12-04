import { afterEach, describe, expect, it, vi } from "vitest";
import { postAi } from "./ai-client";

afterEach(() => vi.unstubAllGlobals());

describe("postAi", () => {
  it("returns the JSON on success", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ question: "Ilan?" })));
    await expect(postAi("/api/ar/generate", {})).resolves.toEqual({ question: "Ilan?" });
  });

  it("throws the route's error message", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: "Pagod na ang AI ngayon. Subukan ulit mamaya." }, { status: 429 })));
    await expect(postAi("/api/ar/polish", {})).rejects.toThrow("Pagod na ang AI ngayon. Subukan ulit mamaya.");
  });

  it("throws a generic message when the network fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    await expect(postAi("/api/ar/polish", {})).rejects.toThrow("Hindi maabot ang AI. Subukan ulit.");
  });
});
