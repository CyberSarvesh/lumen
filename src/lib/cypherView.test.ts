import { describe, expect, it } from "vitest";
import { formatMicros, summariseQueries, tokenizeCypher } from "./cypherView";
import type { ToolChip } from "../types/lumen";

describe("tokenizeCypher", () => {
  it("colours keywords, labels, relationship types and parameters, and loses nothing", () => {
    const q = "MATCH (c:Concept {id: $id})-[:PREREQUISITE_OF|APPLIES_TO]->(n) WHERE n.mastery < 0.6 RETURN n.name AS name";
    const t = tokenizeCypher(q);
    expect(t.map((x) => x.text).join("")).toBe(q);
    const of = (kind: string) => t.filter((x) => x.kind === kind).map((x) => x.text);
    expect(of("kw")).toEqual(["MATCH", "WHERE", "RETURN", "AS"]);
    expect(of("label")).toEqual([":Concept", ":PREREQUISITE_OF|APPLIES_TO"]);
    expect(of("param")).toEqual(["$id"]);
  });

  it("leaves words inside quoted strings alone", () => {
    const t = tokenizeCypher("MATCH (d:Concept {name: 'Match Return'}) RETURN d");
    expect(t.filter((x) => x.kind === "kw").map((x) => x.text)).toEqual(["MATCH", "RETURN"]);
    expect(t.some((x) => x.text.includes("'Match Return'"))).toBe(true);
  });

  it("is case-insensitive about keywords", () => {
    expect(tokenizeCypher("match (n) return n").filter((x) => x.kind === "kw").map((x) => x.text)).toEqual([
      "match",
      "return",
    ]);
  });
});

describe("summariseQueries", () => {
  const q = (write: boolean, error?: string) => ({ cypher: "x", params: {}, rows: 1, write, micros: 5, error });
  const tool = (queries?: ReturnType<typeof q>[]): ToolChip => ({
    id: "1",
    name: "t",
    category: "graph",
    input: {},
    done: true,
    queries,
  });

  it("counts reads, writes and failures across the tools in a reply", () => {
    expect(summariseQueries([tool([q(false), q(false)]), tool([q(true)]), tool([q(false, "boom")]), tool()])).toEqual({
      total: 4,
      reads: 3,
      writes: 1,
      failed: 1,
    });
  });

  it("is empty for the scripted preview tutor, which runs no queries", () => {
    expect(summariseQueries([tool()]).total).toBe(0);
  });
});

describe("formatMicros", () => {
  it("reads in milliseconds", () => {
    expect(formatMicros(400)).toBe("0.4 ms");
    expect(formatMicros(2500)).toBe("2.5 ms");
    expect(formatMicros(48000)).toBe("48 ms");
  });
});
