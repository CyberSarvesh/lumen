import { describe, expect, it } from "vitest";
import { explainTutorError as explain } from "../tutorError";

describe("a model error in plain words", () => {
  const cases: [string, RegExp, boolean, boolean][] = [
    ["Network error calling LM Studio: error sending request", /LM Studio isn't answering/, true, true],
    ["Network error calling Google AI Studio: error sending request", /internet connection/, false, true],
    ["Claude API stream read error: closed", /dropped partway/, false, true],
    ['Google AI Studio error (400 Bad Request): {"error":{"message":"API key not valid. Please pass a valid API key."}}', /didn't accept your key/, true, false],
    ["OpenAI error (401 Unauthorized): Incorrect API key provided", /OpenAI didn't accept/, true, false],
    ['Google AI Studio error (429 Too Many Requests): {"status":"RESOURCE_EXHAUSTED"}', /limit for now/, true, true],
    ["DeepSeek error (402 Payment Required): Insufficient Balance", /run out of credit/, true, true],
    ["Claude API error (400 Bad Request): Your credit balance is too low", /run out of credit/, true, true],
    ["OpenRouter error (404 Not Found): No endpoints found that support tool use", /can't use Lumen's tools/, true, false],
    ["Mistral error (404 Not Found): model x", /doesn't have the model/, true, false],
    ["Groq error (400 Bad Request): maximum context length is 8192 tokens", /too long for the model/, true, false],
    ["xAI error (503 Service Unavailable): busy", /at its end/, false, true],
    ["Groq is busy or rate-limiting this key. Wait a moment and ask again. ({\"error\":1})", /^Groq is busy.*ask again\.$/, true, true],
    ["Mistral has no such model or address. Pick a model in Settings. (nope)", /Pick a model in Settings\.$/, true, false],
    ["OpenRouter has no such model or address. Pick a model in Settings. (No endpoints found that support tool use)", /can't use Lumen's tools/, true, false],
    ["who knows", /Something went wrong/, true, true],
  ];
  it.each(cases)("%s", (raw, say, settings, again) => {
    const p = explain(raw);
    expect(p.say).toMatch(say);
    expect([p.settings, p.again]).toEqual([settings, again]);
    expect(p.raw).toBe(raw);
  });

  it("doesn't blame the key for every bad request", () => {
    expect(explain("OpenAI error (400 Bad Request): Unknown parameter 'temperature'").say).not.toMatch(/key/);
  });
});
