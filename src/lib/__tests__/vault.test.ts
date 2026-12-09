import { describe, expect, it } from "vitest";
import { extractLinks, lineDiff, parseNote, slugify, splitFrontMatter, withBody, withField } from "../vault";

const NOTE = `---
title: Gradient Descent
concept: gradient-descent
tags: [ai, optimization]
---

Walk downhill on the [[Loss Function]] against the [[Gradient Vector|gradient]].
See [[Loss Function#shape]] again.
`;

describe("front matter", () => {
  it("splits fields from the body", () => {
    const { fields, body } = splitFrontMatter(NOTE);
    expect(fields.title).toBe("Gradient Descent");
    expect(fields.concept).toBe("gradient-descent");
    expect(body.startsWith("\nWalk downhill")).toBe(true);
  });

  it("reads Windows line endings the same way", () => {
    const crlf = splitFrontMatter(NOTE.replace(/\n/g, "\r\n"));
    expect(crlf.fields.title).toBe("Gradient Descent");
    expect(crlf.body).toContain("[[Loss Function]]");
  });

  it("treats a note without front matter as all body", () => {
    expect(splitFrontMatter("# Hello\n\ntext")).toEqual({ fields: {}, block: "", body: "# Hello\n\ntext" });
  });

  it("keeps the front matter when the body is replaced", () => {
    const next = withBody(NOTE, "\nNew body.\n");
    expect(splitFrontMatter(next).fields.concept).toBe("gradient-descent");
    expect(splitFrontMatter(next).body).toBe("\nNew body.\n");
  });

  it("sets one field without touching the others", () => {
    const next = withField(NOTE, "title", "Descent");
    const { fields, body } = splitFrontMatter(next);
    expect(fields.title).toBe("Descent");
    expect(fields.tags).toBe("[ai, optimization]");
    expect(body).toContain("Walk downhill");
  });
});

describe("links", () => {
  it("strips aliases and headings, and de-duplicates ignoring case", () => {
    expect(extractLinks("[[A]] [[b|alias]] [[a#h]] [[B]]")).toEqual(["A", "b"]);
  });

  it("parses a note's title, concept, tags and links", () => {
    const n = parseNote("gradient-descent.md", NOTE);
    expect(n.title).toBe("Gradient Descent");
    expect(n.concept).toBe("gradient-descent");
    expect(n.tags).toEqual(["ai", "optimization"]);
    expect(n.links).toEqual(["Loss Function", "Gradient Vector"]);
  });

  it("falls back to the heading, then the file name, for a title", () => {
    expect(parseNote("x.md", "# From Heading\n").title).toBe("From Heading");
    expect(parseNote("chain-rule.md", "text").title).toBe("chain rule");
  });
});

describe("slugify", () => {
  it("makes a safe flat file name", () => {
    expect(slugify("Local Minima & Saddle Points!")).toBe("local-minima-saddle-points");
    expect(slugify("???")).toBe("note");
  });
});

describe("lineDiff", () => {
  it("marks unchanged, added and removed lines", () => {
    const d = lineDiff("a\nb\nc", "a\nB\nc\nd");
    expect(d.filter((l) => l.kind === "add").map((l) => l.text)).toEqual(["B", "d"]);
    expect(d.filter((l) => l.kind === "del").map((l) => l.text)).toEqual(["b"]);
    expect(d.filter((l) => l.kind === "same").map((l) => l.text)).toEqual(["a", "c"]);
  });

  it("ignores CRLF against LF (the +0 −0 review bug)", () => {
    const d = lineDiff("a\r\nb", "a\nb");
    expect(d.every((l) => l.kind === "same")).toBe(true);
  });
});
