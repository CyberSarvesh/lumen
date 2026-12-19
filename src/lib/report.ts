const ISSUES = "https://github.com/CyberSarvesh/lumen/issues/new";

/** Windows hands links to the browser through a path that cuts long ones off. */
const LIMIT = 1900;

/**
 * A new-issue link with the reply filled in, for telling the developer about
 * inappropriate or wrong AI content. Nothing is posted until the person does it.
 */
export function reportUrl(reply: string): string {
  const chars = Array.from(reply.trim().replace(/\p{Cs}/gu, ""));
  const link = (n: number) => {
    const quoted = chars.slice(0, n).join("") + (n < chars.length ? " …" : "");
    const body = `What was wrong with this reply?\n\n\n---\nThe reply (this issue is public, so remove anything personal):\n\n${quoted}`;
    return `${ISSUES}?title=${encodeURIComponent("Report: AI reply")}&body=${encodeURIComponent(body)}`;
  };
  let n = Math.min(chars.length, LIMIT);
  while (n > 0 && link(n).length > LIMIT) n -= Math.ceil((link(n).length - LIMIT) / 9) || 1;
  return link(Math.max(0, n));
}
