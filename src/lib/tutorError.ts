// What went wrong with the model, in words that say what to do about it. The
// message it came from is kept for "Details", since a guess can be wrong.

export interface TutorProblem {
  /** What happened and what to do, in a sentence or two. */
  say: string;
  /** The fix is in Settings: a key, a model, another provider. */
  settings: boolean;
  /** The same message may well work a second time. */
  again: boolean;
  raw: string;
}

const LOCAL = /^(ollama|lm studio|custom)$/i;

export function explainTutorError(raw: string): TutorProblem {
  const p = (say: string, settings: boolean, again: boolean): TutorProblem => ({ say, settings, again, raw });

  const net = /Network error calling (.+?): /.exec(raw);
  if (net) {
    const who = net[1].trim();
    return LOCAL.test(who)
      ? p(`${who === "Custom" ? "Your model server" : who} isn't answering. Open it, make sure its server is running, then try again.`, true, true)
      : p(`Lumen couldn't reach ${who}. Check your internet connection, then try again.`, false, true);
  }
  if (/stream read error/i.test(raw)) return p("The connection dropped partway through the reply.", false, true);

  // Most providers' refusals come already worded (openai_error in agent/mod.rs).
  if (/support.{0,20}(tool|function)/i.test(raw)) return p("This model can't use Lumen's tools, which the tutor needs. Choose another one in Settings.", true, false);
  const worded = raw.replace(/ \(.*\)$/s, "");
  if (/^This model's context is too small/.test(raw) || /has no such model or address/.test(raw) || /didn't accept the key/.test(raw)) return p(worded, true, false);
  if (/balance has run out|is busy or rate-limiting/.test(raw)) return p(worded, true, true);

  const http = /^(.+?) error \((\d{3})[^)]*\)/.exec(raw);
  const who = http?.[1] ?? "The model";
  const code = Number(http?.[2] ?? 0);
  if (code === 401 || code === 403 || /(api|x-api)[ _-]?key.{0,30}(not valid|invalid|incorrect|missing)|(invalid|incorrect).{0,12}api[ _-]?key/i.test(raw))
    return p(`${who} didn't accept your key. Check it in Settings, or paste a new one.`, true, false);
  if (code === 402 || /insufficient[ _](balance|credit|funds|quota)|credit balance is too low|out of credits?/i.test(raw))
    return p(`Your ${who} account has run out of credit. Add some there, or choose another model in Settings.`, true, true);
  if (code === 429 || /rate.?limit|resource.?exhausted/i.test(raw))
    return p(`You've reached ${who}'s limit for now. Wait a minute and try again, or choose another model in Settings.`, true, true);
  if (/context.{0,20}(length|window|size)|too many tokens|prompt is too long|maximum.{0,20}tokens/i.test(raw))
    return p("This lesson has grown too long for the model. Start a new lesson, or choose a model with room for more in Settings.", true, false);
  if (code === 404 || /model.{0,60}(not found|does not exist|not exist)/i.test(raw))
    return p(`${who} doesn't have the model you chose. Pick another in Settings.`, true, false);
  if (code >= 500) return p(`${who} is having trouble at its end. Try again in a few minutes.`, false, true);
  return p("Something went wrong talking to the model.", true, true);
}
