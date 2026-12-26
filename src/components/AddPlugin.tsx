// Add a plugin: choose one, read what it can do, then add it. Nothing in it
// runs before that.
import React, { useEffect, useRef, useState } from "react";
import { ArrowUpRight, FileText, X } from "lucide-react";
import { api } from "../lib/tauri";
import { ABILITIES, EVENTS, readPlugin, type Plugin } from "../lib/plugins/file";
import { PLUGIN_ICONS } from "./pluginIcons";
import type { Plugins } from "./usePlugins";

const SHARED = Object.values(import.meta.glob<string>("../../plugins/*.plugin.html", { query: "?raw", import: "default", eager: true }))
  .flatMap((text) => {
    const r = readPlugin(text); // A test fails on a broken file, so none ships.
    return r.ok ? [{ text, plugin: r.plugin }] : [];
  })
  .sort((a, b) => a.plugin.name.localeCompare(b.plugin.name));
const PLUGINS_PAGE = "https://github.com/CyberSarvesh/lumen/tree/main/plugins";

/** Everything a plugin declared, in words. */
function does(p: Plugin): string[] {
  return [
    ...(p.room ? [`Adds a room called ${p.room.name}`] : []),
    ...(p.commands.length ? [`Adds to Ctrl+K: ${p.commands.map((c) => c.name).join(", ")}`] : []),
    ...p.reactsTo.map((e) => EVENTS[e]),
    ...p.can.map((c) => ABILITIES[c]),
    "Can show you short notes, and save a little of its own on this computer",
  ];
}

interface AddPluginProps {
  plugins: Plugins;
  onClose: () => void;
  /** Go to the room of the one just added. */
  onOpen: (id: string) => void;
}

export const AddPlugin: React.FC<AddPluginProps> = ({ plugins, onClose, onOpen }) => {
  const [file, setFile] = useState<{ text: string; plugin: Plugin } | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [added, setAdded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const look = (text: string) => {
    const r = readPlugin(text);
    setError(null);
    setProblems(r.ok ? [] : r.problems);
    setFile(r.ok ? { text, plugin: r.plugin } : null);
  };
  const take = (f: File | undefined) => {
    if (f) f.text().then(look, () => setProblems(["That file couldn't be read."]));
  };
  const back = () => {
    setFile(null);
    setError(null);
  };
  const add = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      // The same text that was just read out, not the file as it may be by now.
      await plugins.add(file.plugin.id, file.text);
      setAdded(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const p = file?.plugin;
  const have = p && !added ? plugins.added.find((a) => a.id === p.id) : undefined;
  const old = have?.plugin;
  const same = !!old && !!p && JSON.stringify(old) === JSON.stringify(p);
  const runs = plugins.on && !plugins.heldBack;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="bring" role="dialog" aria-modal="true" aria-labelledby="plugin-title" onClick={(e) => e.stopPropagation()}>
        <header className="bring-head">
          <h3 id="plugin-title">{p ? p.name : "Add a plugin"}</h3>
          <button type="button" className="rail-icon" onClick={onClose} aria-label="Close" title="Close  Esc">
            <X size={16} strokeWidth={1.6} />
          </button>
        </header>

        {!p && (
          <div className="bring-body">
            <p>A plugin adds something new to Lumen: a game, a tool, a room of its own. You see what it can do before you add it.</p>
            {SHARED.length > 0 && (
              <div className="bring-vaults">
                {SHARED.map((s) => {
                  const Icon = PLUGIN_ICONS[s.plugin.room?.icon ?? "puzzle"];
                  return (
                    <button key={s.plugin.id} type="button" className="plugin-pick" onClick={() => look(s.text)}>
                      <Icon size={20} strokeWidth={1.5} aria-hidden="true" />
                      <span>
                        <strong>{s.plugin.name}</strong>
                        <small>{s.plugin.about}</small>
                        <small>
                          By {s.plugin.by}
                          {plugins.added.some((a) => a.id === s.plugin.id) && ". You have it."}
                        </small>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            <button
              type="button"
              className={`doc-drop ${over ? "is-over" : ""}`}
              onClick={() => picker.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                take(e.dataTransfer.files[0]);
              }}
            >
              <FileText size={20} strokeWidth={1.5} aria-hidden="true" />
              <span>
                <strong>Open a plugin file</strong>
                <small>A file ending in .plugin.html</small>
              </span>
            </button>
            <input
              ref={picker}
              type="file"
              accept=".html"
              hidden
              onChange={(e) => {
                take(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {problems.length > 0 && (
              <div className="plugin-problems" role="alert">
                <strong>This file can't be added yet</strong>
                <ul>
                  {problems.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {p && !added && (
          <div className="bring-body">
            <p>{p.about}</p>
            <p>
              The file says it was made by {p.by}
              {p.version && `, version ${p.version}`}.
            </p>
            <div className="plugin-does">
              <h4>What it does</h4>
              <ul>
                {does(p).map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
              <h4>What it can't do</h4>
              <ul>
                <li>Light a star, or change your map or notes</li>
                <li>Read your notes, lessons, files or API keys</li>
                <li>Use the internet</li>
              </ul>
            </div>
            {have && (
              <p>
                {same
                  ? "You have this one already."
                  : `This takes the place of ${old ? `${old.name}${old.version && `, version ${old.version}`}, by ${old.by}` : "one you have"}. What it saved is kept.`}
              </p>
            )}
          </div>
        )}

        {p && added && (
          <div className="bring-body">
            <p className="bring-done">{p.name} is added.</p>
            <p>
              {runs
                ? p.room
                  ? `Its room is on the left. You can pause or remove it in Settings, under Plugins.`
                  : `It is running now. You can pause or remove it in Settings, under Plugins.`
                : plugins.heldBack
                  ? "It will run the next time you open Lumen without --no-plugins."
                  : "It will run once you turn plugins on in Settings."}
            </p>
          </div>
        )}

        <footer className="bring-actions">
          {p && !added && (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={back}>
              Back
            </button>
          )}
          <span role={error ? "alert" : "status"} className={error ? "is-error" : ""}>
            {error ?? ""}
          </span>
          {!p && (
            <button type="button" className="btn btn-sm" onClick={() => void api.openExternal(PLUGINS_PAGE)}>
              Make or find one on GitHub <ArrowUpRight size={13} />
            </button>
          )}
          {p && !added && (
            <button type="button" className="btn-primary-sm" disabled={busy || same} onClick={() => void add()}>
              {have && !same ? "Replace it" : "Add plugin"}
            </button>
          )}
          {p && added && (
            <button type="button" className="btn-primary-sm" onClick={() => (runs && p.room ? onOpen(p.id) : onClose())}>
              {runs && p.room ? `Open ${p.room.name}` : "Done"}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
};
