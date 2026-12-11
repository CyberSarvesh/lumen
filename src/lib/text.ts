// Small text transforms shared by the UI. Pure, so they are unit-tested.

/**
 * The tutor sometimes writes a bare formula with no `$...$` around it, which then
 * shows as raw `\frac{dx}{dt}`. If a string holds LaTeX commands, has no math
 * delimiters and reads as a formula (not a sentence), wrap it so it renders.
 */
export function withMath(s: string): string {
  if (s.includes("$") || !/\\[a-zA-Z]{2,}/.test(s)) return s;
  const bare = s.replace(/\\[a-zA-Z]+/g, " ").replace(/\{[^}]*\}/g, " ");
  if (/[A-Za-z]{3,}\s+[A-Za-z]{3,}/.test(bare)) return s; // prose: leave it alone
  return `$${s.trim()}$`;
}

/**
 * KaTeX's accessibility tree reads "f′(3)=9 and f(3)=9" as a jumble of
 * characters. Give each option a spoken label instead.
 */
export function speakable(s: string): string {
  const tex = (m: string) =>
    m
      .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, " $1 over $2 ")
      .replace(/\^\{?2\}?/g, " squared ")
      .replace(/\^\{?3\}?/g, " cubed ")
      .replace(/\^\{([^}]*)\}|\^(\w)/g, (_, a, b) => ` to the ${a ?? b} `)
      .replace(/_\{([^}]*)\}|_(\w)/g, (_, a, b) => ` sub ${a ?? b} `)
      .replace(/(\w)'/g, "$1 prime ")
      .replace(/\\(cdot|times)/g, " times ")
      .replace(/\\(eta|theta|nabla|alpha|lambda|sigma|mu|pi)/g, " $1 ")
      .replace(/\\[a-zA-Z]+/g, " ")
      .replace(/([a-zA-Z])\s*\(/g, "$1 of (")
      .replace(/=/g, " equals ")
      .replace(/[{}()]/g, " ");
  return s
    .replace(/\$\$?([^$]+)\$\$?/g, (_, m: string) => tex(m))
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The tutor sometimes tags a line with an internal id, as in
 * "Derivative (`misc-deriv-value`)". Those mean nothing to a reader: drop the
 * bracketed ones, and a lone `misc-…` code span becomes plain words.
 */
export function hideIds(md: string): string {
  return md
    .replace(/\s*\(`[a-z0-9]+(?:[-_][a-z0-9]+)+`\)/g, "")
    .replace(/`misc-([a-z0-9-]+)`/g, (_, s: string) => s.replace(/-/g, " "));
}
