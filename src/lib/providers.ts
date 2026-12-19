// What the settings page shows for each provider beyond what the backend knows:
// its logo and where to get a key (or the program, for a local one).

const LOGOS = import.meta.glob("../assets/providers/*.svg", {
  eager: true,
  query: "?raw",
  import: "default",
}) as Record<string, string>;

/** The SVG markup bundled for a provider, if it has a logo. */
export const providerLogo = (id: string): string | undefined => LOGOS[`../assets/providers/${id}.svg`];

export const PROVIDER_LINKS: Record<string, string> = {
  gemini: "https://aistudio.google.com/apikey",
  deepseek: "https://platform.deepseek.com/api_keys",
  anthropic: "https://console.anthropic.com/settings/keys",
  openai: "https://platform.openai.com/api-keys",
  openrouter: "https://openrouter.ai/keys",
  vercel: "https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway%2Fapi-keys",
  opencode: "https://opencode.ai/auth",
  groq: "https://console.groq.com/keys",
  mistral: "https://console.mistral.ai/api-keys",
  xai: "https://console.x.ai",
  together: "https://api.together.ai/settings/api-keys",
  ollama: "https://ollama.com/download",
  lmstudio: "https://lmstudio.ai",
};

/** Models that can't hold a lesson: embeddings, speech, pictures and the like. */
const NOT_A_TUTOR = /embed|whisper|tts|transcri|dall-e|moderation|image|audio|realtime|rerank|guard|sora|veo|imagen|lyria|robotics|computer-use|deep-research|antigravity|aqa|nano-banana|gemini-omni|genie/i;

/**
 * The models to offer. Typing narrows the list; a name that is already one of
 * them shows everything, so the learner can switch.
 */
export function offeredModels(all: string[], typed: string): string[] {
  const chat = all.filter((m) => !NOT_A_TUTOR.test(m));
  const q = typed.trim().toLowerCase();
  if (!q || all.includes(typed.trim())) return chat;
  return chat.filter((m) => m.toLowerCase().includes(q));
}
