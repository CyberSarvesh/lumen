import type { ToolChip } from "../types/lumen";

const SITES: Record<string, { name: string; at: string }> = {
  wikipedia: { name: "Wikipedia", at: "https://en.wikipedia.org/" },
  arxiv: { name: "arXiv", at: "https://arxiv.org/" },
  europe_pmc: { name: "Europe PMC", at: "https://europepmc.org/" },
};

export const siteName = (site: unknown) => SITES[String(site)]?.name ?? "another site";

export interface Source {
  title: string;
  url: string;
  year: string;
  site: string;
}

/** The search a reply is waiting on the learner to allow, if there is one. */
export const askingToLookUp = (tools: ToolChip[]) => tools.find((t) => t.name === "look_up" && !t.done);

/** Every page a reply's searches returned, once each. */
export function sourcesOf(tools: ToolChip[]): Source[] {
  const seen = new Set<string>();
  return tools.flatMap((t) => {
    const site = SITES[String(t.input?.site)];
    const found = (t.output as { found?: unknown } | undefined)?.found;
    if (t.name !== "look_up" || !site || !Array.isArray(found)) return [];
    return found.flatMap((f: { title?: unknown; url?: unknown; year?: unknown }) => {
      const url = String(f?.url ?? "");
      if (!url.startsWith(site.at) || seen.has(url)) return [];
      seen.add(url);
      return [{ title: String(f.title ?? url), url, year: String(f.year ?? ""), site: site.name }];
    });
  });
}
