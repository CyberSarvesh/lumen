// Reads the almost-JSON that models write for drawings: comments, single
// quotes, bare names, an extra comma, a bracket left open at the end, 2*pi
// where a number belongs, a sentence before or after. Anything it would have
// to guess at is an error, so the drawing can be asked for again instead.

import { tryParseExpr } from "./expr";

const SYMBOLS: Record<string, string> = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ",
  kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", phi: "φ", varphi: "φ",
  chi: "χ", psi: "ψ", omega: "ω", Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Sigma: "Σ", Phi: "Φ", Psi: "Ψ",
  Omega: "Ω", times: "×", cdot: "·", div: "÷", pm: "±", approx: "≈", neq: "≠", leq: "≤", geq: "≥", infty: "∞",
  to: "→", rightarrow: "→", leftarrow: "←", rightleftharpoons: "⇌", circ: "°", partial: "∂", nabla: "∇", sum: "Σ", int: "∫",
};
const LATEX = new RegExp(`\\\\{1,2}(${Object.keys(SYMBOLS).join("|")})(?![A-Za-z])`, "g");

const bracket = (s: string) => (/[\s+-]/.test(s.trim()) ? `(${s})` : s);

/**
 * Labels are plain text, so \alpha becomes α. Done before parsing, because
 * JSON reads the \t of \theta and the \b of \beta as a tab and a backspace.
 */
const symbols = (src: string) =>
  src
    // "Let\nu = 2" is a new line and a u, not a ν.
    .replace(LATEX, (all, name: string) => (all === "\\nu" ? all : SYMBOLS[name]))
    .replace(/\\{1,2}(sin|cos|tan|ln|log|exp)(?![A-Za-z])/g, "$1")
    .replace(/\\{1,2}(?:text|mathrm|mathbf|vec|hat)\{([^{}"]*)\}/g, "$1")
    .replace(/\\{1,2}sqrt\{([^{}"]*)\}/g, "sqrt($1)")
    .replace(/\\{1,2}[dt]?frac\{([^{}"]*)\}\{([^{}"]*)\}/g, (_, a: string, b: string) => `${bracket(a)}/${bracket(b)}`);

/** What a sum like "-2*pi" comes to, or null if it isn't one. */
export function constant(src: string): number | null {
  if (!/[\dπ]|pi|tau/.test(src) || /^\d{4}-\d/.test(src)) return null; // 2024-05 is a date
  const f = tryParseExpr(src);
  if (!f) return null;
  const v = f(0);
  return isFinite(v) && f(1) === v && f(2.5) === v ? v : null;
}

/** A number, however it was written: 3, "3" or "2*pi". */
export function num(v: unknown): number | null {
  if (typeof v === "number") return isFinite(v) ? v : null;
  if (typeof v !== "string" || v.trim() === "") return null;
  if (isFinite(Number(v))) return Number(v);
  return /pi|π|tau/.test(v) ? constant(v) : null;
}

/** JSON text to a value. `repaired` says whether it needed help. Throws JSON.parse's own error if it can't be read. */
export function readLoose(input: string): { value: unknown; repaired: boolean } {
  const src = symbols(input);
  try {
    return { value: JSON.parse(src), repaired: false };
  } catch (strict) {
    try {
      return { value: new Reader(src).read(), repaired: true };
    } catch {
      throw strict;
    }
  }
}

/** Where the drawing at the start of `src` ends, or null if it isn't whole. */
export function drawingEnd(src: string): number | null {
  if (!src.trimStart().startsWith("{")) return null;
  try {
    const r = new Reader(src);
    r.read();
    return r.cut ? null : r.i;
  } catch {
    return null;
  }
}

const QUOTES: Record<string, string> = { '"': '"', "'": "'", "“": "”", "‘": "’" };
const ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f" };

class Reader {
  i = 0;
  /** The text ran out with brackets still open. */
  cut = false;
  /** The brackets still open, innermost last. */
  private open: string[] = [];
  constructor(private s: string) {}

  read(): unknown {
    this.i = this.s.indexOf("{");
    if (this.i < 0) throw new Error("no object");
    const v = this.object();
    // A stray bracket or a sentence after it is fine; more of the drawing isn't.
    if (/["'\w]\s*:\s*["'[{\d-]/.test(this.s.slice(this.i))) throw new Error("text after the end");
    return v;
  }

  private space() {
    const m = /^(?:\s|\/\/[^\n]*|\/\*[\s\S]*?\*\/)+/.exec(this.s.slice(this.i));
    if (m) this.i += m[0].length;
  }

  /** Step past `close`. Also true at the end of the text, or at the bracket of something further out. */
  private closed(close: string): boolean {
    this.space();
    const c = this.s[this.i];
    if (c === close) this.i++;
    else if (c === undefined) this.cut = true;
    else if (!((c === "]" || c === "}") && this.open.slice(0, -1).includes(c))) return false;
    this.open.pop();
    return true;
  }

  private items(close: string, one: () => void) {
    this.i++;
    this.open.push(close);
    if (this.closed(close)) return;
    for (;;) {
      one();
      this.space();
      const comma = this.s[this.i] === ",";
      if (comma) this.i++;
      if (this.closed(close)) return;
      if (!comma) throw new Error("expected a comma");
    }
  }

  private object(): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    this.items("}", () => {
      this.space();
      const key = QUOTES[this.s[this.i]] ? this.text() : this.name();
      this.space();
      if (this.s[this.i++] !== ":") throw new Error("expected a colon");
      const v = this.value();
      if (key !== "__proto__") out[key] = v;
    });
    return out;
  }

  private name(): string {
    const m = /^[\w$-]+/.exec(this.s.slice(this.i));
    if (!m) throw new Error("expected a name");
    this.i += m[0].length;
    return m[0];
  }

  private array(): unknown[] {
    const out: unknown[] = [];
    this.items("]", () => out.push(this.value()));
    return out;
  }

  private value(): unknown {
    this.space();
    const c = this.s[this.i];
    if (c === "{") return this.object();
    if (c === "[") return this.array();
    if (QUOTES[c]) return this.text();
    return this.bare();
  }

  private text(): string {
    const start = this.s[this.i++];
    const end = QUOTES[start];
    let out = "";
    for (; this.i < this.s.length; this.i++) {
      const c = this.s[this.i];
      if (c === "\\") {
        const n = this.s[++this.i];
        const hex = /^u([0-9a-fA-F]{4})/.exec(this.s.slice(this.i, this.i + 5));
        if (hex) {
          out += String.fromCharCode(parseInt(hex[1], 16));
          this.i += 4;
        } else if (n in ESCAPES) out += ESCAPES[n];
        // \" is a quote; \s of \sqrt was meant as written.
        else out += n === undefined ? "" : /[a-zA-Z]/.test(n) ? `\\${n}` : n;
      } else if (c === end && (end === '"' || /^\s*(?:[,:\]}]|$)/.test(this.s.slice(this.i + 1)))) {
        // An apostrophe, as in 'Newton's law', is not the end.
        this.i++;
        return out;
      } else out += c;
    }
    throw new Error("text never ends");
  }

  /** Something without quotes: true, 2*pi, v*cos(a), or a plain word. */
  private bare(): unknown {
    const from = this.i;
    let depth = 0;
    for (; this.i < this.s.length; this.i++) {
      const c = this.s[this.i];
      if (c === "(") depth++;
      else if (c === ")") depth--;
      else if (/[\n\]}"'{[:]/.test(c) || (c === "," && depth <= 0) || this.s.startsWith("//", this.i)) break;
    }
    const word = this.s.slice(from, this.i).trim();
    if (!word) throw new Error("expected a value");
    const known: Record<string, unknown> = { true: true, True: true, false: false, False: false, null: null, None: null, undefined: null };
    if (Object.hasOwn(known, word)) return known[word];
    return constant(word) ?? word;
  }
}
