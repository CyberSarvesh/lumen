// Which plugins there are, which of them run, and how each is doing.
import { useCallback, useEffect, useMemo, useState } from "react";
import { readPlugin, type Plugin } from "../lib/plugins/file";
import { shelf } from "../lib/plugins/shelf";

export interface AddedPlugin {
  id: string;
  paused: boolean;
  /** Null when its file can't be read any more. */
  plugin: Plugin | null;
}

export interface Plugins {
  supported: boolean;
  on: boolean;
  heldBack: boolean;
  added: AddedPlugin[];
  /** Read, allowed and not paused: these have a box. */
  running: Plugin[];
  /** What went wrong in each since it started, if anything did. */
  trouble: Record<string, string>;
  setTrouble: (id: string, what: string | null) => void;
  add: (id: string, text: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  pause: (id: string, paused: boolean) => Promise<void>;
  setOn: (on: boolean) => Promise<void>;
}

export function usePlugins(): Plugins {
  const [state, setState] = useState({ supported: false, on: true, heldBack: false, added: [] as (AddedPlugin & { text: string })[] });
  const [trouble, setAllTrouble] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const s = await shelf.list();
    setState((was) => ({
      supported: s.supported,
      on: s.on,
      heldBack: s.held_back,
      added: s.plugins.map(({ id, text, paused }) => {
        // The same file keeps the same object, so a box isn't rebuilt under the learner.
        const old = was.added.find((a) => a.id === id && a.text === text);
        const r = old ? null : readPlugin(text);
        const plugin = old ? old.plugin : r?.ok && r.plugin.id === id ? r.plugin : null;
        return { id, text, paused, plugin };
      }),
    }));
  }, []);
  useEffect(() => {
    load().catch((e) => console.error("Could not read the plugins:", e));
  }, [load]);

  const setTrouble = useCallback(
    (id: string, what: string | null) =>
      setAllTrouble((t) => {
        if ((t[id] ?? null) === what) return t;
        const { [id]: _, ...rest } = t;
        return what ? { ...rest, [id]: what } : rest;
      }),
    []
  );
  const then = useCallback(
    async (id: string | null, change: Promise<void>) => {
      await change;
      if (id) setTrouble(id, null);
      await load();
    },
    [load, setTrouble]
  );

  const running = useMemo(
    () =>
      state.supported && state.on && !state.heldBack ? state.added.flatMap((a) => (a.plugin && !a.paused ? [a.plugin] : [])) : [],
    [state]
  );

  return useMemo(
    () => ({
      ...state,
      running,
      trouble,
      setTrouble,
      add: (id, text) => then(id, shelf.add(id, text)),
      remove: (id) => then(id, shelf.remove(id)),
      pause: (id, paused) => then(id, shelf.pause(id, paused)),
      setOn: (on) => then(null, shelf.setOn(on)),
    }),
    [state, running, trouble, setTrouble, then]
  );
}
