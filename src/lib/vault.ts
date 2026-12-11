// Vault helpers shared by the desktop app and the browser preview: parsing notes
// the same way the Rust side does, a line diff for reviewing suggestions, and a
// preview store (seeded from /vault, edits kept in localStorage).
import type { ConceptNode, VaultNote, VaultRenamed, VaultSuggestion } from "../types/lumen";
import { currentPack, packKey } from "./demoPacks";

export function slugify(title: string): string {
  const s = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70)
    .replace(/-+$/, "");
  return s || "note";
}

export function splitFrontMatter(raw: string): { fields: Record<string, string>; block: string; body: string } {
  const text = raw.replace(/^﻿/, "");
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { fields: {}, block: "", body: text };
  const fields: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i > 0) fields[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return { fields, block: m[0], body: text.slice(m[0].length) };
}

/**
 * The prose of a note: fenced blocks and `inline code` blanked out, so JSON in
 * a drawing (`"edges": [["A","B"]]`) is never read as `[[links]]`. Same as
 * prose_only in storage/vault.rs.
 */
export function proseOnly(body: string): string {
  let fenced = false;
  return body
    .split("\n")
    .map((line) => {
      if (line.trimStart().startsWith("```")) {
        fenced = !fenced;
        return "";
      }
      return fenced ? "" : line.replace(/`[^`]*`/g, (m) => " ".repeat(m.length));
    })
    .join("\n");
}

/** `[[Target]]`, `[[Target|alias]]`, `[[Target#heading]]` → `Target`. */
export function extractLinks(body: string): string[] {
  const out: string[] = [];
  for (const m of proseOnly(body).matchAll(/\[\[([^\]\n]+)\]\]/g)) {
    const t = m[1].split(/[|#]/)[0].trim();
    if (t && !out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t);
  }
  return out;
}

const unquote = (s: string) => s.replace(/^["']|["']$/g, "");

export function parseNote(path: string, raw: string, updatedAt = ""): VaultNote {
  const { fields, body } = splitFrontMatter(raw);
  const heading = body.split(/\r?\n/).find((l) => l.startsWith("# "));
  const tags = fields.tags
    ? fields.tags
        .replace(/^\[|\]$/g, "")
        .split(",")
        .map((t) => unquote(t.trim()))
        .filter(Boolean)
    : [];
  return {
    path,
    title: unquote(fields.title ?? "") || heading?.slice(2).trim() || path.replace(/\.md$/, "").replace(/-/g, " "),
    concept: unquote(fields.concept ?? "") || null,
    tags,
    links: extractLinks(body),
    content: raw,
    body,
    updated_at: updatedAt,
  };
}

/** Replace the body, keeping the front matter. */
export function withBody(raw: string, body: string): string {
  return splitFrontMatter(raw).block + body;
}

/** Set or replace one front-matter field. */
export function withField(raw: string, key: string, value: string): string {
  const { fields, body } = splitFrontMatter(raw);
  const next = { ...fields, [key]: value };
  const lines = Object.entries(next)
    .filter(([, v]) => v !== "")
    .map(([k, v]) => `${k}: ${v}`);
  return `---\n${lines.join("\n")}\n---\n${body.startsWith("\n") ? body : `\n${body}`}`;
}

export interface DiffLine {
  kind: "same" | "add" | "del";
  text: string;
}

/** Line diff by longest common subsequence: small notes, so O(n·m) is fine. */
export function lineDiff(before: string, after: string): DiffLine[] {
  const a = before.split(/\r?\n/);
  const b = after.split(/\r?\n/);
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ kind: "same", text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ kind: "del", text: a[i++] });
    else out.push({ kind: "add", text: b[j++] });
  }
  while (i < n) out.push({ kind: "del", text: a[i++] });
  while (j < m) out.push({ kind: "add", text: b[j++] });
  return out;
}

/**
 * The vault list, fading first: notes whose idea is due for review, soonest
 * due first (then the dimmest), so what needs you stands out. The rest keep
 * their order. `conceptOf` finds a note's idea (by id or title).
 */
export function fadingFirst(
  notes: VaultNote[],
  conceptOf: (n: VaultNote) => ConceptNode | undefined
): { fading: VaultNote[]; rest: VaultNote[] } {
  const fading: { n: VaultNote; c: ConceptNode }[] = [];
  const rest: VaultNote[] = [];
  for (const n of notes) {
    const c = conceptOf(n);
    if (c?.due_for_review) fading.push({ n, c });
    else rest.push(n);
  }
  fading.sort(
    (a, b) =>
      (a.c.next_review || "9999").localeCompare(b.c.next_review || "9999") ||
      a.c.mastery - b.c.mastery ||
      a.n.title.localeCompare(b.n.title)
  );
  return { fading: fading.map((x) => x.n), rest };
}

/* ------------------------------------------------------- preview store */

const SEED = import.meta.glob<string>("/src-tauri/starter/vault/*.md", { query: "?raw", import: "default", eager: true });
// Each preview pack keeps its own vault (the seeded pack under the original keys).
const KEY = () => packKey("lumen.vault");
const SUG_KEY = () => packKey("lumen.vaultSuggestions");

interface Stored {
  files: Record<string, { content: string; at: string }>;
}

function load(): Stored {
  try {
    const s = JSON.parse(localStorage.getItem(KEY()) ?? "null");
    if (s?.files) return s;
  } catch {
    /* fall through to the seed */
  }
  const files: Stored["files"] = {};
  const at = new Date(Date.now() - 2 * 864e5).toISOString();
  // Git on Windows may check the notes out with CRLF; keep the store in LF.
  const pack = currentPack();
  for (const [p, content] of Object.entries(SEED)) {
    const file = p.split("/").pop()!;
    const text = content.replace(/\r\n/g, "\n");
    const concept = unquote(splitFrontMatter(text).fields.concept ?? "") || null;
    if (pack.vault(file, concept)) files[file] = { content: text, at };
  }
  return { files };
}

function save(s: Stored) {
  localStorage.setItem(KEY(), JSON.stringify(s));
}

/** One example suggestion so the review flow can be seen without the tutor. */
function seedSuggestions(files: Stored["files"]): VaultSuggestion[] {
  const gd = files["gradient-descent.md"]?.content;
  if (!gd || !gd.includes("Why does it sometimes get stuck?")) return [];
  const after = gd.replace(
    "Questions I still have:\n- Why does it sometimes get stuck?",
    "## Why it can get stuck\n\nIt only ever looks at the slope right where it stands. Where the ground is flat in every direction (a [[Local Minima & Saddle Points|local minimum or a saddle]]), the gradient is $0$ and the steps shrink to nothing, even if a deeper valley is nearby.\n\n[[Stochastic Gradient Descent]] helps: its noisy steps can shake it out of shallow dips."
  );
  return [
    {
      id: "sug-preview1",
      path: "gradient-descent.md",
      title: "Gradient Descent",
      before: gd,
      after,
      reason: "Answers your open question about getting stuck, and links [[Local Minima & Saddle Points]].",
      created_at: new Date().toISOString(),
    },
  ];
}

/** `[[Old]]`, `[[old|shown]]`, `[[Old#part]]` → the same with `next`, outside code. */
export function rewriteLinks(body: string, old: string, next: string): { text: string; count: number } {
  const want = old.trim().toLowerCase();
  let count = 0;
  let fenced = false;
  const text = body
    .split(/(?<=\n)/)
    .map((line) => {
      if (line.trimStart().startsWith("```")) {
        fenced = !fenced;
        return line;
      }
      if (fenced || !line.includes("[[")) return line;
      // Odd pieces of a split on ` are inline code: leave them alone.
      return line
        .split("`")
        .map((part, k) =>
          k % 2 === 1
            ? part
            : part.replace(/\[\[([^\]\n]*?)\]\]/g, (m, inner: string) => {
                const cut = inner.search(/[|#]/);
                const target = cut < 0 ? inner : inner.slice(0, cut);
                if (target.trim().toLowerCase() !== want) return m;
                count++;
                return `[[${next.trim()}${cut < 0 ? "" : inner.slice(cut)}]]`;
              })
        )
        .join("`");
    })
    .join("");
  return { text, count };
}

const previewTrash = new Map<string, { path: string; content: string }>();

export const previewVault = {
  list(): VaultNote[] {
    const s = load();
    return Object.entries(s.files)
      .map(([p, f]) => parseNote(p, f.content, f.at))
      .sort((a, b) => a.title.localeCompare(b.title));
  },
  save(path: string, content: string): VaultNote {
    const s = load();
    const at = new Date().toISOString();
    s.files[path] = { content, at };
    save(s);
    return parseNote(path, content, at);
  },
  remove(path: string): string {
    const s = load();
    const id = `${path.replace(/\.md$/, "")}-${Date.now()}.md`;
    if (s.files[path]) previewTrash.set(id, { path, content: s.files[path].content });
    delete s.files[path];
    save(s);
    return id;
  },
  restore(id: string): VaultNote {
    const t = previewTrash.get(id);
    if (!t) throw new Error("That note is no longer in the trash.");
    previewTrash.delete(id);
    const s = load();
    const base = t.path.replace(/\.md$/, "");
    let path = t.path;
    for (let i = 2; s.files[path]; i++) path = `${base}-${i}.md`;
    return previewVault.save(path, t.content);
  },
  rename(path: string, title: string): VaultRenamed {
    const s = load();
    const f = s.files[path];
    if (!f) throw new Error(`No note '${path}'`);
    const old = parseNote(path, f.content, f.at).title;
    const next = title.trim();
    if (!next) throw new Error("A note needs a title");
    const relinked: string[] = [];
    const at = new Date().toISOString();
    for (const [p, other] of Object.entries(s.files)) {
      if (p === path) continue;
      const r = rewriteLinks(other.content, old, next);
      if (r.count) {
        s.files[p] = { content: r.text, at };
        relinked.push(p);
      }
    }
    const wanted = `${slugify(next)}.md`;
    const to = wanted !== path && !s.files[wanted] ? wanted : path;
    delete s.files[path];
    s.files[to] = { content: withField(f.content, "title", next), at };
    save(s);
    return { note: parseNote(to, s.files[to].content, at), old_path: path, relinked };
  },
  create(title: string, concept?: string | null, body = ""): VaultNote {
    const s = load();
    const base = slugify(title);
    let path = `${base}.md`;
    for (let i = 2; s.files[path]; i++) path = `${base}-${i}.md`;
    const fm = `---\ntitle: ${title.trim()}\n${concept ? `concept: ${concept}\n` : ""}---\n\n`;
    return previewVault.save(path, `${fm}${body.trim()}\n`);
  },
  suggestions(): VaultSuggestion[] {
    const raw = localStorage.getItem(SUG_KEY());
    if (raw === null) return seedSuggestions(load().files);
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  },
  resolve(id: string, accept: boolean): VaultNote | null {
    const all = previewVault.suggestions();
    const s = all.find((x) => x.id === id);
    if (!s) throw new Error(`No suggestion '${id}'`);
    let note: VaultNote | null = null;
    if (accept) {
      const cur = load().files[s.path]?.content;
      if (cur !== s.before) throw new Error(`'${s.title}' changed after this suggestion was made; it was not applied`);
      note = previewVault.save(s.path, s.after);
    }
    localStorage.setItem(SUG_KEY(), JSON.stringify(all.filter((x) => x.id !== id)));
    return note;
  },
};
