// A small, safe maths parser for drawings: it reads "2x^2 - sin(x)/3" into a
// function of one variable without ever evaluating text as code (notes and
// the tutor both write these). Supports + - * / ^, unary minus, brackets,
// implicit multiplication (2x, 3(x+1), x sin(x)), constants pi and e, and
// the usual functions.

type Node =
  | { k: "num"; v: number }
  | { k: "var" }
  | { k: "param"; name: string }
  | { k: "neg"; a: Node }
  | { k: "bin"; op: "+" | "-" | "*" | "/" | "^"; a: Node; b: Node }
  | { k: "call"; f: (x: number) => number; a: Node };

const FUNCS: Record<string, (x: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  arcsin: Math.asin,
  arccos: Math.acos,
  arctan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  exp: Math.exp,
  ln: Math.log,
  log: Math.log10,
  log10: Math.log10,
  log2: Math.log2,
  sqrt: Math.sqrt,
  abs: Math.abs,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  sign: Math.sign,
  sigmoid: (x) => 1 / (1 + Math.exp(-x)),
  relu: (x) => Math.max(0, x),
};
const CONSTS: Record<string, number> = { pi: Math.PI, π: Math.PI, e: Math.E, tau: 2 * Math.PI };

type Tok = { t: "num"; v: number } | { t: "id"; v: string } | { t: "op"; v: string };

function tokenize(src: string, variable: string, params: readonly string[]): Tok[] {
  const out: Tok[] = [];
  const s = src.replace(/\*\*/g, "^").replace(/[·×]/g, "*").replace(/−/g, "-");
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) {
      i++;
    } else if (/[0-9.]/.test(c)) {
      const m = s.slice(i).match(/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i)!;
      out.push({ t: "num", v: parseFloat(m[0]) });
      i += m[0].length;
    } else if (/[a-zA-Zπ]/.test(c)) {
      const m = s.slice(i).match(/^(π|[a-zA-Z][a-zA-Z0-9_]*)/)!;
      let word = m[0];
      // Split run-together names: "xsin" -> x, sin; "2pix" -> pi, x.
      while (word.length) {
        const known = [variable, ...params, ...Object.keys(FUNCS), ...Object.keys(CONSTS)]
          .filter((k) => word.startsWith(k))
          .sort((a, b) => b.length - a.length)[0];
        if (!known) throw new Error(`Unknown name "${word}"`);
        out.push({ t: "id", v: known });
        word = word.slice(known.length);
      }
      i += m[0].length;
    } else if ("+-*/^(),".includes(c)) {
      out.push({ t: "op", v: c });
      i++;
    } else {
      throw new Error(`Unexpected "${c}"`);
    }
  }
  return out;
}

/** Values for named parameters, e.g. { a: 2 } for "a sin(x)". */
export type Params = Record<string, number>;

/**
 * Parse `src` as a function of `variable` (default x), with optional named
 * parameters read from `env` at each call. Throws a readable Error.
 */
export function parseExprWith(
  src: string,
  variable = "x",
  params: readonly string[] = []
): (x: number, env?: Params) => number {
  if (src.length > 400) throw new Error("Expression is too long");
  for (const name of params)
    if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(name) || name === variable || name in FUNCS || name in CONSTS)
      throw new Error(`"${name}" can't be a parameter name`);
  const toks = tokenize(src, variable, params);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => peek()?.t === "op" && peek()!.v === v;
  const expect = (v: string) => {
    if (!isOp(v)) throw new Error(`Expected "${v}"`);
    p++;
  };
  // A token that can start a factor directly after another (implicit multiply).
  const startsFactor = () => {
    const t = peek();
    return !!t && (t.t === "num" || t.t === "id" || (t.t === "op" && t.v === "("));
  };

  const expr = (): Node => {
    let a = term();
    while (isOp("+") || isOp("-")) {
      const op = (toks[p++] as { v: string }).v as "+" | "-";
      a = { k: "bin", op, a, b: term() };
    }
    return a;
  };
  const term = (): Node => {
    let a = unary();
    for (;;) {
      if (isOp("*") || isOp("/")) {
        const op = (toks[p++] as { v: string }).v as "*" | "/";
        a = { k: "bin", op, a, b: unary() };
      } else if (startsFactor()) {
        a = { k: "bin", op: "*", a, b: power() };
      } else return a;
    }
  };
  const unary = (): Node => {
    if (isOp("-")) {
      p++;
      return { k: "neg", a: unary() };
    }
    if (isOp("+")) {
      p++;
      return unary();
    }
    return power();
  };
  const power = (): Node => {
    const base = atom();
    if (isOp("^")) {
      p++;
      return { k: "bin", op: "^", a: base, b: unary() }; // right-associative
    }
    return base;
  };
  const atom = (): Node => {
    const t = peek();
    if (!t) throw new Error("Expression ends too soon");
    if (t.t === "num") {
      p++;
      return { k: "num", v: t.v };
    }
    if (t.t === "id") {
      p++;
      if (t.v === variable) return { k: "var" };
      if (params.includes(t.v)) return { k: "param", name: t.v };
      if (t.v in CONSTS) return { k: "num", v: CONSTS[t.v] };
      const f = FUNCS[t.v];
      // sin(x), or sin x / sin 2x without brackets
      if (isOp("(")) {
        p++;
        const a = expr();
        expect(")");
        return { k: "call", f, a };
      }
      // Without brackets the argument is the run of factors that follows, up
      // to the next function: sin 2x = sin(2x), sin x cos x = sin(x)·cos(x).
      let arg = power();
      while (startsFactor() && !(peek()!.t === "id" && (peek() as { v: string }).v in FUNCS)) {
        arg = { k: "bin", op: "*", a: arg, b: power() };
      }
      return { k: "call", f, a: arg };
    }
    if (t.v === "(") {
      p++;
      const a = expr();
      expect(")");
      return a;
    }
    throw new Error(`Unexpected "${t.v}"`);
  };

  const tree = expr();
  if (p < toks.length) throw new Error(`Unexpected "${(toks[p] as { v: unknown }).v}"`);

  const ev = (n: Node, x: number, env: Params): number => {
    switch (n.k) {
      case "num":
        return n.v;
      case "var":
        return x;
      case "param":
        return env[n.name] ?? NaN;
      case "neg":
        return -ev(n.a, x, env);
      case "call":
        return n.f(ev(n.a, x, env));
      case "bin": {
        const a = ev(n.a, x, env);
        const b = ev(n.b, x, env);
        return n.op === "+" ? a + b : n.op === "-" ? a - b : n.op === "*" ? a * b : n.op === "/" ? a / b : Math.pow(a, b);
      }
    }
  };
  return (x: number, env: Params = {}) => ev(tree, x, env);
}

/** Parse `src` as a function of `variable` (default x). Throws a readable Error. */
export function parseExpr(src: string, variable = "x"): (x: number) => number {
  const f = parseExprWith(src, variable);
  return (x) => f(x);
}

/** parseExpr that returns null instead of throwing. */
export function tryParseExpr(src: string, variable = "x"): ((x: number) => number) | null {
  try {
    return parseExpr(src, variable);
  } catch {
    return null;
  }
}
