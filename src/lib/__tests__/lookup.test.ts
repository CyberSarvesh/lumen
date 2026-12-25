import { expect, it } from "vitest";
import type { ToolChip } from "../../types/lumen";
import { askingToLookUp, sourcesOf } from "../lookup";

const chip = (over: Partial<ToolChip>): ToolChip => ({ id: "1", name: "look_up", category: "workspace", input: { site: "wikipedia" }, done: true, ...over });

it("lists each page once, and only links to the site that was searched", () => {
  const page = { title: "Chain rule", url: "https://en.wikipedia.org/wiki/Chain_rule", year: "" };
  const tools = [
    chip({ output: { found: [page, { title: "Bad", url: "https://evil.example/" }] } }),
    chip({ output: { found: [page] } }),
    chip({ output: { status: "declined" } }),
    chip({ name: "get_subgraph", output: { found: [{ ...page, url: `${page.url}2` }] } }),
  ];
  expect(sourcesOf(tools)).toEqual([{ ...page, site: "Wikipedia" }]);
});

it("knows when a search is waiting for an answer", () => {
  expect(askingToLookUp([chip({}), chip({ id: "2", done: false })])?.id).toBe("2");
  expect(askingToLookUp([chip({}), chip({ name: "vault_read", done: false })])).toBeUndefined();
});
