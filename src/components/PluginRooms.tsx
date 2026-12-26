// Every running plugin has one box, kept for as long as it runs: walking out of
// its room hides it, so a game is where you left it and reactions keep working.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { FullGraphResponse } from "../types/lumen";
import { buildBox, SANDBOX } from "../lib/plugins/box";
import type { Plugin } from "../lib/plugins/file";
import { boxFonts } from "../lib/plugins/fonts";
import { limiter, mapFor, MAX_SAVE, newsBetween, plain, readAsk, themeNow, type Ask, type News } from "../lib/plugins/host";
import { shelf } from "../lib/plugins/shelf";

interface BoxProps {
  plugin: Plugin;
  /** Its room is the one on screen. */
  open: boolean;
  graph: FullGraphResponse | null;
  /** What just happened, sent on to plugins that asked to hear it. */
  news: News[];
  picked: Picked | null;
  onSay: (from: string, text: string) => void;
  onTrouble: (id: string, what: string | null) => void;
}

/** A command the learner just picked. `n` tells two picks of the same one apart. */
export interface Picked {
  plugin: string;
  command: string;
  n: number;
}

/** How long a plugin has to start before Lumen says it didn't. */
const START_MS = 6000;
/** One that misses this many checks in a row is stuck, in a loop most likely. */
const CHECK_MS = 4000;
const MOST_MISSED = 4;

const PluginBox: React.FC<BoxProps> = ({ plugin, open, graph, news, picked, onSay, onTrouble }) => {
  const frame = useRef<HTMLIFrameElement>(null);
  const [page, setPage] = useState<string | null>(null);
  /** Why there is nothing to see, when there isn't. */
  const [down, setDown] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const loads = useRef(0);
  const missed = useRef(0);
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
    loads.current = 0;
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
    const maySpeak = limiter(1, 5000);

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
        case "say": {
          const text = plain(value, 160);
          if (!text) throw new Error("There was nothing to say.");
          // Too soon after the last: left out, which is no fault in the plugin.
          if (maySpeak()) onSay(plugin.name, text);
          return;
        }
      }
    };

    const onMessage = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      if (!flood()) return stop("It was stopped because it sent far too many messages.");
      const m = readAsk(e.data);
      if (!m) return;
      if (m.ask === "ready") return setReady(true);
      if (m.ask === "pong") return void (missed.current = 0);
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
  }, [page, plugin, onSay, onTrouble, send, stop]);

  useEffect(() => {
    if (!page || !ready) return;
    missed.current = 0;
    const t = window.setInterval(() => {
      // Counted, not timed, so waking the computer up isn't mistaken for it.
      if (++missed.current > MOST_MISSED) stop("It stopped responding.");
      else send({ ping: 1 });
    }, CHECK_MS);
    return () => window.clearInterval(t);
  }, [page, ready, send, stop]);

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

  const done = useRef(picked);
  useEffect(() => {
    // One picked before the plugin was ready waits for it.
    if (!ready || !picked || done.current === picked || picked.plugin !== plugin.id) return;
    done.current = picked;
    send({ command: picked.command });
  }, [picked, ready, plugin, send]);

  const heard = useRef(news);
  useEffect(() => {
    // Only news from after it started, and each piece once.
    if (heard.current === news) return;
    heard.current = news;
    if (ready) for (const n of news) if (plugin.reactsTo.includes(n.event)) tell(n.event, n.data);
  }, [news, ready, plugin, tell]);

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
        <iframe
          ref={frame}
          title={`${plugin.name}, a plugin`}
          sandbox={SANDBOX}
          srcDoc={page}
          referrerPolicy="no-referrer"
          className={ready ? "" : "is-starting"}
          onLoad={() => {
            // One page, once: the guards stop it from arriving anywhere else.
            if (++loads.current > 1) stop("It was stopped because it tried to go to another page.");
          }}
        />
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

/** How long a note stays. */
const NOTE_MS = 8000;

interface PluginRoomsProps extends Pick<BoxProps, "graph" | "picked" | "onTrouble"> {
  running: Plugin[];
  /** A different map is taking this one's place, so what changes is not news. */
  swapping: boolean;
  /** Counts lessons begun. */
  lessons: number;
  /** The id of the plugin whose room is on screen. */
  open: string | null;
}

export const PluginRooms: React.FC<PluginRoomsProps> = ({ running, open, graph, picked, swapping, lessons, onTrouble }) => {
  const [news, setNews] = useState<News[]>([]);
  const [note, setNote] = useState<{ from: string; text: string } | null>(null);
  const onSay = useCallback((from: string, text: string) => setNote({ from, text }), []);

  const last = useRef({ graph, swapping, lessons });
  useEffect(() => {
    const was = last.current;
    last.current = { graph, swapping, lessons };
    const found: News[] = was.graph && graph && was.graph !== graph && !was.swapping && !swapping ? newsBetween(was.graph, graph) : [];
    if (lessons > was.lessons) found.push({ event: "lesson-started", data: null });
    if (found.length) setNews(found);
  }, [graph, swapping, lessons]);

  useEffect(() => {
    if (!note) return;
    const t = window.setTimeout(() => setNote(null), NOTE_MS);
    return () => window.clearTimeout(t);
  }, [note]);

  return (
    <>
      <div className="plugin-rooms" hidden={!open}>
        {running.map((p) => (
          <PluginBox key={p.id} plugin={p} open={open === p.id} graph={graph} news={news} picked={picked} onSay={onSay} onTrouble={onTrouble} />
        ))}
      </div>
      <div className="plugin-note-spot" role="status">
        {note && (
          <div className="plugin-note">
            <p>
              <small>{note.from}</small>
              {note.text}
            </p>
            <button type="button" className="rail-icon" onClick={() => setNote(null)} aria-label="Close this note">
              <X size={14} strokeWidth={1.6} />
            </button>
          </div>
        )}
      </div>
    </>
  );
};
