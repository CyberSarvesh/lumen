import { lazy } from "react";
import type React from "react";
import type { ComponentManifest, ComponentProps, RegisteredComponent } from "./types";

// Auto-discover every component manifest and React component under components/*/
// Adding a new component folder requires ZERO changes to the harness!
const manifestModules = import.meta.glob<{ manifest: ComponentManifest }>(
  "./*/manifest.ts",
  { eager: true }
);

// Manifests are tiny and needed up front (the tutor's tool list, the path rail).
// The instruments themselves load on first use, each in its own chunk.
const componentModules = import.meta.glob<{ default: React.ComponentType<ComponentProps> }>("./*/*.tsx");

export const registeredComponents: RegisteredComponent[] = Object.entries(manifestModules)
  .map(([manifestPath, mod]): RegisteredComponent | null => {
    const folder = manifestPath.split("/")[1];
    const compEntry = Object.entries(componentModules).find(([compPath]) =>
      compPath.startsWith(`./${folder}/`)
    );
    if (!compEntry || !mod.manifest) return null;
    return {
      manifest: mod.manifest,
      Component: lazy(compEntry[1]),
    };
  })
  .filter((item): item is RegisteredComponent => item !== null);

export const componentById: Record<string, RegisteredComponent> = Object.fromEntries(
  registeredComponents.map((c) => [c.manifest.id, c])
);

export const allManifests: ComponentManifest[] = registeredComponents.map((c) => c.manifest);

/** The titles of the instruments in a lesson, which keeps them by id, in the order they were opened. */
export const titlesOf = (inLesson: Record<string, unknown>): string[] => Object.keys(inLesson).flatMap((id) => componentById[id]?.manifest.title ?? []);
