import { describe, expect, it } from "vitest";
import { offeredModels, providerLogo, PROVIDER_LINKS } from "../providers";

const ALL = ["gpt-5", "gpt-5-mini", "text-embedding-3-small", "tts-1", "whisper-1", "gpt-image-1"];

describe("offeredModels", () => {
  it("leaves out models that can't teach", () => {
    expect(offeredModels(ALL, "")).toEqual(["gpt-5", "gpt-5-mini"]);
  });
  it("narrows as a name is typed, and shows all once it is one of them", () => {
    expect(offeredModels(ALL, "MINI")).toEqual(["gpt-5-mini"]);
    expect(offeredModels(ALL, "gpt-5")).toEqual(["gpt-5", "gpt-5-mini"]);
    expect(offeredModels(ALL, "nothing")).toEqual([]);
  });
});

describe("provider logos and links", () => {
  it("has a logo and a secure link for every provider but the custom one", () => {
    for (const [id, url] of Object.entries(PROVIDER_LINKS)) {
      expect(providerLogo(id), id).toContain("<svg");
      expect(url.startsWith("https://"), id).toBe(true);
    }
    expect(Object.keys(PROVIDER_LINKS)).toHaveLength(13);
  });
});
