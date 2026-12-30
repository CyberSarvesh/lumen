import { describe, expect, it } from "vitest";
import { GALLERY, linkTo, placeOf } from "../gallery";
import { isSubject } from "../subjects";
import { normalize } from "../visual";

const all = GALLERY.flatMap((kind) => kind.examples.map((example) => ({ kind, example })));

describe("the page of drawings", () => {
  it.each(all.map((p) => [linkTo(p), p] as const))("%s draws, and its link leads back to it", (link, p) => {
    const r = normalize(JSON.stringify(p.example.draw));
    expect(r.ok ? "" : r.error).toBe("");
    expect(placeOf(link)).toEqual(p);
    expect(isSubject(p.kind.subject)).toBe(true);
  });

  it("has no link twice, and goes to the start from a broken one", () => {
    expect(new Set(all.map(linkTo)).size).toBe(all.length);
    expect(placeOf("#draw")).toEqual(all[0]);
    expect(placeOf("#draw/matrix/nonsense")!.kind.id).toBe("matrix");
    expect(placeOf("#draw/nonsense")).toEqual(all[0]);
    expect(placeOf("#instrument-next_word")).toBeNull();
    expect(placeOf("")).toBeNull();
  });

  it("takes one of your own, or says what is wrong", () => {
    const own = (id: string, text: string) => normalize(GALLERY.find((k) => k.id === id)!.own!.make(text));
    expect(own("molecule", "Aspirin").ok).toBe(true);
    expect(own("surface", "z = x*y").ok).toBe(true);
    expect(own("surface", "x +")).toMatchObject({ ok: false });
    // The page shows its own words for this one.
    expect((own("molecule", "unobtainium") as { error: string }).error).toContain('needs "smiles"');
  });
});
