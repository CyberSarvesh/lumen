import type React from "react";
import type { ComponentManifest, ComponentProps, RegisteredComponent } from "./types";

// Auto-discover every component manifest and React component under components/*/
// Adding a new component folder requires ZERO changes to the harness!
const manifestModules = import.meta.glob<{ manifest: ComponentManifest }>(
  "./*/manifest.ts",
  { eager: true }
);

const componentModules = import.meta.glob<{ default: React.ComponentType<ComponentProps> }>(
  "./*/*.tsx",
  { eager: true }
);

export const registeredComponents: RegisteredComponent[] = Object.entries(manifestModules)
  .map(([manifestPath, mod]) => {
    const folder = manifestPath.split("/")[1];
    const compEntry = Object.entries(componentModules).find(([compPath]) =>
      compPath.startsWith(`./${folder}/`)
    );
    if (!compEntry || !mod.manifest) return null;
    return {
      manifest: mod.manifest,
      Component: compEntry[1].default,
    };
  })
  .filter((item): item is RegisteredComponent => item !== null);

export const componentById: Record<string, RegisteredComponent> = Object.fromEntries(
  registeredComponents.map((c) => [c.manifest.id, c])
);

export const allManifests: ComponentManifest[] = registeredComponents.map((c) => c.manifest);
