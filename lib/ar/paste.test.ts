import { describe, expect, it } from "vitest";
import { foreignImageCount, pastesAsImages } from "./paste";

describe("pastesAsImages", () => {
  it("pastes text when the clipboard also carries a picture of it", () => {
    expect(pastesAsImages({ text: "Require the quarter", html: "", files: 1 })).toBe(false);
    expect(pastesAsImages({ text: "", html: "<p>Require the quarter</p>", files: 1 })).toBe(false);
  });

  it("pastes images when there is no text", () => {
    expect(pastesAsImages({ text: "  ", html: "", files: 2 })).toBe(true);
    expect(pastesAsImages({ text: "", html: '<img src="https://x/y.png">', files: 1 })).toBe(true);
  });

  it("does nothing special without files", () => {
    expect(pastesAsImages({ text: "", html: "", files: 0 })).toBe(false);
  });
});

describe("foreignImageCount", () => {
  it("counts images that did not come from this editor", () => {
    expect(foreignImageCount('<p>a</p><img src="https://docs.google.com/x.png"><img alt="b" src="blob:z">')).toBe(2);
  });

  it("ignores this editor's own screenshots", () => {
    expect(foreignImageCount('<img data-id="abc" src="blob:z"><p>x</p>')).toBe(0);
    expect(foreignImageCount("")).toBe(0);
  });
});
