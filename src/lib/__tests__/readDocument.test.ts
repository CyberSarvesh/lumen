import { describe, expect, it } from "vitest";
import { excerpt, readDocument, tidyPage } from "../readDocument";

describe("reading a document", () => {
  it("takes whole pages until the room runs out, and says where it stopped", () => {
    const pages = ["a".repeat(10), "b".repeat(10), "c".repeat(10)];
    expect(excerpt(pages, 1, 3, 100)).toMatchObject({ to: 3, cut: false });
    expect(excerpt(pages, 1, 3, 25)).toEqual({ text: `${pages[0]}\n\n${pages[1]}`, to: 2, cut: false });
    expect(excerpt(pages, 2, 9, 100).to).toBe(3);
    expect(excerpt(pages, 3, 3, 4)).toEqual({ text: "cccc", to: 3, cut: true });
  });

  it("evens out spacing and drops control characters", () => {
    expect(tidyPage("Week  1 \r\n\r\n\r\n\r\n\u0000 Limits\t and\u00a0slopes ")).toBe("Week 1\n\nLimits and slopes");
  });

  it("reads a text file, and says so when there is nothing in it", async () => {
    const words = "Week 1: limits. Week 2: derivatives and the chain rule.";
    expect(await readDocument(new File([words], "Calculus 1.md"))).toEqual({ title: "Calculus 1", pages: [words] });
    await expect(readDocument(new File(["  "], "empty.txt"))).rejects.toThrow("nothing to read");
  });
});
