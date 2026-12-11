import type { QueryTrace, ToolChip } from "../types/lumen";

export type CypherTokenKind = "kw" | "label" | "param" | "text";
export interface CypherToken {
  kind: CypherTokenKind;
  text: string;
}

const KEYWORDS = new Set([
  "MATCH", "OPTIONAL", "WHERE", "RETURN", "ORDER", "BY", "CREATE", "MERGE", "SET", "DELETE", "DETACH",
  "REMOVE", "WITH", "LIMIT", "SKIP", "DISTINCT", "AS", "UNWIND", "ON", "CASE", "WHEN", "THEN", "ELSE",
  "END", "AND", "OR", "NOT", "IN", "DESC", "ASC", "NULL", "TRUE", "FALSE", "UNION", "EXISTS",
]);

/**
 * Split a statement into pieces a reader can colour: keywords, `:Label`s
 * and relationship types, and `$parameters`. Everything else, strings
 * included, stays as plain text. Joining the pieces gives back the input.
 */
export function tokenizeCypher(cypher: string): CypherToken[] {
  const out: CypherToken[] = [];
  const push = (kind: CypherTokenKind, text: string) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (last && last.kind === kind && kind === "text") last.text += text;
    else out.push({ kind, text });
  };
  // Quoted strings first, so a word inside one is never coloured.
  const re = /('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")|(\$[A-Za-z_]\w*)|(:[A-Za-z_]\w*(?:\|[A-Za-z_]\w*)*)|([A-Za-z_]\w*)/g;
  let at = 0;
  for (let m = re.exec(cypher); m; m = re.exec(cypher)) {
    push("text", cypher.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[1]) push("text", m[1]);
    else if (m[2]) push("param", m[2]);
    else if (m[3]) push("label", m[3]);
    else push(KEYWORDS.has(m[4].toUpperCase()) ? "kw" : "text", m[4]);
  }
  push("text", cypher.slice(at));
  return out;
}

export interface QuerySummary {
  total: number;
  reads: number;
  writes: number;
  failed: number;
}

/** How many statements the tutor put to the graph in a reply, for the one-line summary. */
export function summariseQueries(tools: ToolChip[]): QuerySummary {
  const all: QueryTrace[] = tools.flatMap((t) => t.queries ?? []);
  return {
    total: all.length,
    writes: all.filter((q) => q.write).length,
    reads: all.filter((q) => !q.write).length,
    failed: all.filter((q) => q.error).length,
  };
}

/** "0.4 ms", "12 ms": the time a statement took, in a unit that reads well. */
export function formatMicros(micros: number): string {
  const ms = micros / 1000;
  return ms < 10 ? `${(Math.round(ms * 10) / 10).toString()} ms` : `${Math.round(ms)} ms`;
}
