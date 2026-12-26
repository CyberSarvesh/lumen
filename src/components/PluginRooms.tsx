// Every running plugin has one box, kept for as long as it runs: walking out of
// its room hides it, so a game is where you left it and reactions keep working.
import React, { useCallback, useEffect, useRef, useState } from "react";
import type { FullGraphResponse } from "../types/lumen";
import { buildBox, SANDBOX } from "../lib/plugins/box";
import type { Plugin } from "../lib/plugins/file";
import { boxFonts } from "../lib/plugins/fonts";
import { limiter, mapFor, MAX_SAVE, plain, readAsk, themeNow, type Ask } from "../lib/plugins/host";
import { shelf } from "../lib/plugins/shelf";

interface BoxProps {
  plugin: Plugin;
  /** Its room is the one on screen. */
  open: boolean;
  graph: FullGraphResponse | null;
  onTrouble: (id: string, what: string | null) => void;
}

/** How long a plugin has to start before Lumen says it didn't. */
const START_MS = 6000;

const PluginBox: React.FC<BoxProps> = ({ plugin, open, graph, onTrouble }) => {
  const frame = useRef<HTMLIFrameElement>(null);
  const [page, setPage] = useState<string | null>(null);
  /** Why there is nothing to see, when there isn't. */
  const [down, setDown] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const live = useRef({ open, graph });
  live.current = { open, graph };

  const send = useCallback((m: object) => frame.current?.contentWindow?.postMessage({ lumen: 1, ...m }, "*"), []);
  const tell = useCallback((event: string, data?: unknown) => send({ event, data }), [send]);
  const stop = useCallback(
    (why: string) => {
      setDown(why);
      setPage(null);
      onTrouble(plugin.id, why);
    },
    [plugin.id, onTrouble]
  );

  useEffect(() => {
    let gone = false;
    setReady(false);
    setDown(null);
    boxFonts()
      .then((fonts) => buildBox(plugin, themeNow(), fonts))
      .then(
        (p) => {
          if (!gone) setPage(p);
        },
        (e) => {
          if (!gone) stop(`It couldn't be opened: ${e}`);
        }
      );
    return () => {
      gone = true;
    };
  }, [plugin, stop]);

  useEffect(() => {
    if (!page || ready) return;
    const t = window.setTimeout(() => stop("It didn't start. Its script probably has a mistake in it."), START_MS);
    return () => window.clearTimeout(t);
  }, [page, ready, stop]);

  useEffect(() => {
    if (!page) return;
    const flood = limiter(400, 1000);
    const enough = limiter(40, 1000);

    const answer = async ({ ask, value }: Ask): Promise<unknown> => {
      switch (ask) {
        case "map":
          if (!plugin.can.includes("map")) throw new Error('This plugin didn\'t ask to see the map: add "map" to "can".');
          return mapFor(live.current.graph);
        case "save":
          if (value.length > MAX_SAVE) throw new Error("A plugin can save up to 200 KB.");
          return shelf.save(plugin.id, value);
        case "load":
          return shelf.load(plugin.id);
      }
    };

    const onMessage = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      if (!flood()) return stop("It was stopped because it sent far too many messages.");
      const m = readAsk(e.data);
      if (!m) return;
      if (m.ask === "ready") return setReady(true);
      if (m.ask === "trouble") return onTrouble(plugin.id, plain(m.value, 200));
      if (m.ask === "key") {
        // Only for the room on screen, and only the keys that move around Lumen.
        if (live.current.open && document.activeElement === frame.current && ["k", "1", "2", "3", ","].includes(m.value))
          window.dispatchEvent(new KeyboardEvent("keydown", { key: m.value, ctrlKey: true, cancelable: true }));
        return;
      }
      const reply = (r: object) => m.n && send({ reply: m.n, ...r });
      if (!enough()) return void reply({ error: "Too many requests at once." });
      answer(m).then(
        (v) => reply({ value: v }),
        (err) => reply({ error: err instanceof Error ? err.message : String(err) })
      );
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [page, plugin, onTrouble, send, stop]);

  useEffect(() => {
    if (!ready) return;
    const seen = new MutationObserver(() => tell("theme-changed", themeNow()));
    seen.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-palette"] });
    // It may have changed between building the page and now.
    tell("theme-changed", themeNow());
    return () => seen.disconnect();
  }, [ready, tell]);

  useEffect(() => {
    if (ready && plugin.can.includes("map")) tell("map-changed");
  }, [ready, plugin, graph, tell]);

  useEffect(() => {
    if (!ready || !open) return;
    tell("room-opened");
    frame.current?.focus();
    return () => {
      tell("room-closed");
    };
  }, [ready, open, tell]);

  return (
    <div className="plugin-room" hidden={!open}>
      {page && (
        <iframe ref={frame} title={`${plugin.name}, a plugin`} sandbox={SANDBOX} srcDoc={page} referrerPolicy="no-referrer" className={ready ? "" : "is-starting"} />
      )}
      {down && (
        <div className="stage-empty">
          <p>
            {plugin.name} isn't running. {down}
          </p>
        </div>
      )}
    </div>
  );
};

interface PluginRoomsProps extends Pick<BoxProps, "graph" | "onTrouble"> {
  running: Plugin[];
  /** The id of the plugin whose room is on screen. */
  open: string | null;
}

export const PluginRooms: React.FC<PluginRoomsProps> = ({ running, open, ...rest }) => (
  <div className="plugin-rooms" hidden={!open}>
    {running.map((p) => (
      <PluginBox key={p.id} plugin={p} open={open === p.id} {...rest} />
    ))}
  </div>
);
