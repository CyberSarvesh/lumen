// One window for everything that is set once: the tutor's model and key, the
// look, the learner's data, the keys, and what this is.
import React, { useEffect, useState } from "react";
import { ArrowUpRight, Bot, Database, Info, Keyboard, Palette, Puzzle, Server, Trash2, X } from "lucide-react";
import type { AiAppsStatus, ApiKeyStatus, LlmProvider, ProviderInfo, ProviderSettings } from "../types/lumen";
import { api } from "../lib/tauri";
import { offeredModels, providerLogo, PROVIDER_LINKS } from "../lib/providers";
import pkg from "../../package.json";
import { LumenMark } from "./Rail";
import { onTextSize, setTextSize, SIZES, textSize } from "../lib/textSize";
import type { Plugins } from "./usePlugins";
import { CUSTOM_ID, modeOf, THEMES, tokens, type Choice, type Mode, type Trio } from "../lib/themes";

export type SettingsSection = "tutor" | "appearance" | "data" | "plugins" | "shortcuts" | "about";


interface SettingsModalProps {
  /** The browser preview has no tutor key or data folder to set. */
  desktop: boolean;
  status: ApiKeyStatus;
  storePath: string;
  /** Which section to open on. */
  start?: SettingsSection;
  choice: Choice;
  onTheme: (choice: Choice) => void;
  onSave: (provider: LlmProvider, settings: ProviderSettings) => Promise<void>;
  onDelete: (provider: LlmProvider) => Promise<void>;
  onSelectProvider: (provider: LlmProvider) => Promise<void>;
  onStartOver: () => void;
  onBringNotes: () => void;
  onMapDocument: () => void;
  onOpenPack: () => void;
  /** Not there while the map is empty. */
  onMakePack?: () => void;
  /** What they want to learn, waiting for a model to teach it. */
  waiting: string | null;
  onStudy: () => void;
  plugins: Plugins;
  onAddPlugin: () => void;
  onReplayTour: () => void;
  onClose: () => void;
}

const SECTIONS: { id: SettingsSection; label: string; Icon: typeof Bot; desktopOnly?: boolean }[] = [
  { id: "tutor", label: "Tutor", Icon: Bot, desktopOnly: true },
  { id: "appearance", label: "Appearance", Icon: Palette },
  { id: "data", label: "Your data", Icon: Database, desktopOnly: true },
  { id: "plugins", label: "Plugins", Icon: Puzzle },
  { id: "shortcuts", label: "Shortcuts", Icon: Keyboard },
  { id: "about", label: "About", Icon: Info },
];

const SHORTCUTS: { group: string; keys: [string[], string][] }[] = [
  {
    group: "Getting around",
    keys: [
      [["Ctrl", "K"], "Find an idea or a note"],
      [["Ctrl", "1 2 3"], "Map, Lesson, Notes"],
      [["Ctrl", "Shift", "L"], "New lesson"],
      [["Ctrl", ","], "Settings"],
      [["Ctrl", "+ −"], "Larger or smaller text"],
    ],
  },
  {
    group: "Lesson and notes",
    keys: [
      [["Enter"], "Send to the tutor"],
      [["Shift", "Enter"], "New line"],
      [["Ctrl", "N"], "New note"],
      [["Ctrl", "E"], "Read or edit a note"],
    ],
  },
  {
    group: "On the map",
    keys: [
      [["1 to 4"], "Change the lens"],
      [["?"], "Every map key"],
    ],
  },
];

/** A name and what it does on the left, the control on the right. */
const Row: React.FC<{ title: string; hint?: React.ReactNode; children?: React.ReactNode }> = ({ title, hint, children }) => (
  <div className="set-row">
    <div className="set-row-text">
      <strong>{title}</strong>
      {hint && <span>{hint}</span>}
    </div>
    {children}
  </div>
);

export const SettingsModal: React.FC<SettingsModalProps> = (props) => {
  const { desktop, status, storePath, onClose } = props;
  const sections = SECTIONS.filter((s) => desktop || !s.desktopOnly);
  const [section, setSection] = useState<SettingsSection>(props.start ?? sections[0].id);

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

  // The folder that holds data/, notes and session pages.
  const folder = storePath.replace(/[\\/]data[\\/][^\\/]+$/, "");

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="settings" role="dialog" aria-modal="true" aria-label="Settings" onClick={(e) => e.stopPropagation()}>
        <header className="set-head">
          <h3>Settings</h3>
          <nav className="set-nav" aria-label="Settings sections">
            {sections.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                className={section === id ? "is-on" : ""}
                aria-current={section === id}
                onClick={() => setSection(id)}
              >
                <Icon size={15} strokeWidth={1.6} />
                {label}
              </button>
            ))}
          </nav>
          <button type="button" className="rail-icon set-close" onClick={onClose} aria-label="Close settings" title="Close  Esc">
            <X size={16} strokeWidth={1.6} />
          </button>
        </header>

        {section === "tutor" ? (
          <TutorPanel {...props} />
        ) : (
          <section className="set-body">
            {section === "appearance" && (
              <>
                <ThemePicker choice={props.choice} onChoose={props.onTheme} />
                {desktop && <TextSize />}
                <Row title="Welcome tour" hint="A few short stops around the map.">
                  <button type="button" className="btn btn-sm" onClick={props.onReplayTour}>
                    Take the tour
                  </button>
                </Row>
              </>
            )}

            {section === "data" && (
              <>
                <Row title="Where it is kept" hint={<code className="mono set-path">{folder}</code>}>
                  <button type="button" className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(folder)}>
                    Copy path
                  </button>
                </Row>
                <Row title="Bring your notes" hint="Add an Obsidian vault or a folder of Markdown notes to your map.">
                  <button type="button" className="btn btn-sm" onClick={props.onBringNotes}>
                    Choose a folder…
                  </button>
                </Row>
                <Row title="Map a syllabus or PDF" hint="Turn a course outline, a chapter or a paper into ideas on your map. You choose which to add.">
                  <button type="button" className="btn btn-sm" onClick={props.onMapDocument}>
                    Choose a file…
                  </button>
                </Row>
                <MapPacks onOpen={props.onOpenPack} onMake={props.onMakePack} />
                <Row title="Study together" hint="Swap a file with a friend to see both your skies on one map, and what you could teach each other.">
                  <button type="button" className="btn btn-sm" onClick={props.onStudy}>
                    Compare maps…
                  </button>
                </Row>
                <AiApps />
                <Row
                  title="Start over"
                  hint="Put this map away and begin another. Your notes stay."
                >
                  <button type="button" className="btn btn-sm set-danger" onClick={props.onStartOver}>
                    Start over…
                  </button>
                </Row>
                <KeptMap />
                <p className="set-note">
                  Everything stays on this computer. What you say to the tutor is sent to the provider you chose, or
                  stays here too with a local model. An AI app you connect can read your map, add answers and ideas, and use the instruments; it sees your notes only if you let it.
                </p>
              </>
            )}

            {section === "plugins" && <PluginList plugins={props.plugins} onAdd={props.onAddPlugin} />}

            {section === "shortcuts" && (
              <div className="set-shortcuts">
                {SHORTCUTS.map(({ group, keys }) => (
                  <div key={group}>
                    <h4>{group}</h4>
                    {keys.map(([combo, what]) => (
                      <div className="set-key" key={what}>
                        <span>{what}</span>
                        <span>
                          {combo.map((k) => (
                            <kbd key={k}>{k}</kbd>
                          ))}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}

            {section === "about" && (
              <>
                <div className="set-about">
                  <LumenMark size={72} />
                  <h4>Lumen {pkg.version}</h4>
                  <p>A tutor that remembers how your understanding is connected.</p>
                  <button type="button" className="btn btn-sm" onClick={() => api.openExternal("https://github.com/CyberSarvesh/lumen")}>
                    Source on GitHub <ArrowUpRight size={13} />
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => api.openExternal("https://github.com/CyberSarvesh/lumen/issues/new")}>
                    Report a problem <ArrowUpRight size={13} />
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => api.openExternal("https://github.com/CyberSarvesh/lumen/blob/main/PRIVACY.md")}>
                    Privacy policy <ArrowUpRight size={13} />
                  </button>
                </div>
                <Row title="Built on" hint="Relate by Neo4j, Tauri and React. MIT license." />
                {desktop && <Row title="Active model" hint={status.configured ? status.model : "No model set up yet"} />}
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
};

/** Let other AI apps teach from this map, and copy what they need to find it. */
const MapPacks: React.FC<{ onOpen: () => void; onMake?: () => void }> = ({ onOpen, onMake }) => {
  const [added, setAdded] = useState<{ title: string; ideas: number }[]>([]);
  const [asking, setAsking] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const ideas = (n: number) => `${n} idea${n === 1 ? "" : "s"}`;

  const load = () => api.listAddedPacks().then(setAdded, (e) => setSaid(String(e)));
  useEffect(() => void load(), []);

  const remove = async (title: string) => {
    setAsking(null);
    try {
      const [gone, stayed] = await api.removeMapPack(title);
      setSaid(`${ideas(gone)} taken off your map.${stayed ? ` ${ideas(stayed)} stayed, because you have used them or something you kept rests on them.` : ""}`);
      await load();
    } catch (e) {
      setSaid(String(e));
    }
  };

  return (
    <>
      <Row title="Map packs" hint="Add a set of linked ideas someone made, or save part of your map as a file for someone else.">
        <button type="button" className="btn btn-sm" onClick={onOpen}>
          Add a pack…
        </button>
        {onMake && (
          <button type="button" className="btn btn-sm" onClick={onMake}>
            Make a pack…
          </button>
        )}
      </Row>
      {added.map((p) => (
        <Row
          key={p.title}
          title={p.title}
          hint={asking === p.title ? "Ideas you have answered, written about or built on stay. The rest go." : `${ideas(p.ideas)} on your map from this pack.`}
        >
          {asking === p.title && (
            <button type="button" className="btn btn-sm" onClick={() => setAsking(null)}>
              Keep it
            </button>
          )}
          <button type="button" className="btn btn-sm set-danger" onClick={() => (asking === p.title ? void remove(p.title) : setAsking(p.title))}>
            {asking === p.title ? "Remove its ideas" : "Remove…"}
          </button>
        </Row>
      ))}
      {said && (
        <p className="set-note" role="status">
          {said}
        </p>
      )}
    </>
  );
};

const TextSize: React.FC = () => {
  const [now, setNow] = useState(textSize);
  useEffect(() => onTextSize(() => setNow(textSize())), []);
  return (
    <Row title="Text size" hint="Makes everything in the window larger or smaller.">
      <div className="nav-tabs set-sizes" role="radiogroup" aria-label="Text size">
        {SIZES.map((s) => (
          <button key={s.zoom} type="button" role="radio" aria-checked={now === s.zoom} className={`nav-tab ${now === s.zoom ? "active" : ""}`} onClick={() => setTextSize(s.zoom)}>
            {s.label}
          </button>
        ))}
      </div>
    </Row>
  );
};

/** The map from before "Start over", in case that was a mistake. */
const KeptMap: React.FC = () => {
  const [at, setAt] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.getKeptMap().then((k) => setAt(k?.at ?? null), () => {});
  }, []);
  if (at === null) return null;
  const day = new Date(at * 1000).toLocaleDateString(undefined, { day: "numeric", month: "long" });
  return (
    <Row
      title="Your earlier map"
      hint={
        error ??
        (asking
          ? "It takes the place of this one, which is kept instead, so you can swap back. Lumen closes and opens again."
          : `Put away on ${day}.`)
      }
    >
      {asking && (
        <button type="button" className="btn btn-sm" onClick={() => setAsking(false)}>
          Not now
        </button>
      )}
      <button type="button" className="btn btn-sm" onClick={() => (asking ? api.bringBackMap().catch((e) => setError(String(e))) : setAsking(true))}>
        {asking ? "Swap and reopen" : "Bring it back…"}
      </button>
    </Row>
  );
};

const PluginList: React.FC<{ plugins: Plugins; onAdd: () => void }> = ({ plugins, onAdd }) => {
  const [asking, setAsking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const attempt = (change: Promise<void>) => {
    setError(null);
    setAsking(null);
    change.catch((e) => setError(String(e)));
  };

  if (!plugins.supported) return <p className="set-note">Plugins work in Lumen on Windows for now.</p>;
  return (
    <>
      <Row title="Plugins" hint="Games, tools and rooms other people made. A plugin can't use the internet, read your notes or keys, or light a star.">
        {plugins.added.length > 0 && !plugins.heldBack && (
          <button type="button" className="btn btn-sm" onClick={() => attempt(plugins.setOn(!plugins.on))}>
            {plugins.on ? "Turn all off" : "Turn on"}
          </button>
        )}
        <button type="button" className="btn btn-sm" onClick={onAdd}>
          Add a plugin…
        </button>
      </Row>
      {plugins.heldBack && <p className="set-note">Lumen was opened without plugins, so none are running. Close it and open it as usual to bring them back.</p>}
      {plugins.added.map(({ id, plugin, paused }) => (
        <Row
          key={id}
          title={plugin?.name ?? id}
          hint={
            asking === id
              ? "Everything it saved goes too."
              : !plugin
                ? "Its file can't be read any more. Remove it, then add it again."
                : (plugins.trouble[id] && !paused && plugins.on ? `Something went wrong in it: ${plugins.trouble[id]}` : `${plugin.about} By ${plugin.by}.`)
          }
        >
          {asking === id ? (
            <button type="button" className="btn btn-sm" onClick={() => setAsking(null)}>
              Keep it
            </button>
          ) : (
            plugin && (
              <button type="button" className="btn btn-sm" disabled={!plugins.on || plugins.heldBack} onClick={() => attempt(plugins.pause(id, !paused))}>
                {paused ? "Resume" : "Pause"}
              </button>
            )
          )}
          <button type="button" className="btn btn-sm set-danger" onClick={() => (asking === id ? attempt(plugins.remove(id)) : setAsking(id))}>
            {asking === id ? "Remove" : "Remove…"}
          </button>
        </Row>
      ))}
      {plugins.added.length === 0 && <p className="set-note">You haven't added any yet.</p>}
      {error && (
        <p className="set-note set-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
};

const AiApps: React.FC = () => {
  const [status, setStatus] = useState<AiAppsStatus | null>(null);
  const [said, setSaid] = useState<string | null>(null);

  useEffect(() => {
    api.getAiApps().then(setStatus, (e) => setSaid(String(e)));
  }, []);

  const turn = (on: boolean, notes: boolean) => {
    setSaid(null);
    api.setAiApps(on, notes).then(setStatus, (e) => setSaid(String(e)));
  };
  const copy = (setup: string) =>
    navigator.clipboard.writeText(setup).then(
      () => setSaid("Copied. Paste it into the app's MCP settings, then restart the app."),
      () => setSaid("Couldn't copy. Try again.")
    );

  const on = status?.on ?? false;
  const used = status?.last && `${status.last.app} last used it at ${new Date(status.last.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.`;
  return (
    <>
      <Row
        title="AI apps"
        hint={
          on
            ? `On while Lumen is open. ${used ?? "No app has used it yet."}`
            : "Let an AI app you already use, such as Claude, teach from your map and record your answers. No API key needed."
        }
      >
        <button type="button" className="btn btn-sm" aria-pressed={on} disabled={!status} onClick={() => turn(!on, status?.notes ?? false)}>
          {on ? "Turn off" : "Turn on"}
        </button>
      </Row>
      {on && (
        <Row
          title="Let them read your notes"
          hint={
            status?.notes
              ? "They can read any note and suggest changes. You accept or reject each one."
              : "Off. Turn it on for help with your notes: each change they suggest waits for you to accept it."
          }
        >
          <button type="button" className="btn btn-sm" aria-pressed={status?.notes} onClick={() => turn(true, !status?.notes)}>
            {status?.notes ? "Turn off" : "Turn on"}
          </button>
        </Row>
      )}
      {on && (
        <Row
          title="Connect an app"
          hint={said ?? (status?.setup ? "Copy the setup, then paste it into the app's MCP settings." : "The connecting program is missing. Reinstall Lumen to get it back.")}
        >
          <button type="button" className="btn btn-sm" disabled={!status?.setup} onClick={() => status?.setup && copy(status.setup)}>
            Copy setup
          </button>
        </Row>
      )}
      {!on && said && <p className="set-note set-error" role="alert">{said}</p>}
    </>
  );
};

/** A provider's logo; a plain server for one that has none. */
const Mark: React.FC<{ id: string; size?: number }> = ({ id, size = 18 }) => {
  const svg = providerLogo(id);
  return svg ? (
    // Bundled with the app, never fetched.
    <span className="set-mark" style={{ fontSize: size }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
  ) : (
    <span className="set-mark" style={{ fontSize: size }} aria-hidden="true">
      <Server size={size} strokeWidth={1.6} />
    </span>
  );
};

const GROUPS: { title: string; has: (p: ProviderInfo) => boolean }[] = [
  { title: "Online", has: (p) => p.needs_key },
  { title: "On your computer", has: (p) => !p.takes_key },
  { title: "Your own server", has: (p) => p.takes_key && !p.needs_key },
];

const TutorPanel: React.FC<SettingsModalProps> = (props) => {
  const { status } = props;
  const [picked, setPicked] = useState<LlmProvider>(status.provider);
  // Eleven names mean nothing to someone new, so they start from two ways in.
  const [chosen, setChosen] = useState(status.configured);
  const pick = (id: LlmProvider) => {
    setPicked(id);
    setChosen(true);
  };
  const info = status.providers.find((p) => p.id === picked) ?? status.providers[0];
  const inUse = (p: ProviderInfo) => status.configured && status.provider === p.id;

  return (
    <div className="set-tutor">
      <nav className="set-providers" aria-label="Model providers">
        {GROUPS.map(({ title, has }) => (
          <div key={title} role="group" aria-label={title}>
            <h5>{title}</h5>
            {status.providers.filter(has).map((p) => (
              <button
                key={p.id}
                type="button"
                className={`set-provider ${chosen && info?.id === p.id ? "is-on" : ""} ${inUse(p) ? "is-lit" : p.configured ? "is-ready" : ""}`}
                aria-current={chosen && info?.id === p.id}
                onClick={() => pick(p.id)}
              >
                <Mark id={p.id} size={15} />
                <span>{p.label}</span>
                {p.configured && <small>{inUse(p) ? "In use" : "Ready"}</small>}
              </button>
            ))}
          </div>
        ))}
      </nav>
      {!status.configured && !chosen ? (
        <EasyRoutes {...props} onPick={pick} />
      ) : (
        info && <ProviderForm key={info.id} info={info} inUse={inUse(info)} {...props} />
      )}
    </div>
  );
};

/** With no tutor yet: the two ways that cost nothing, and what each asks of you. */
const EasyRoutes: React.FC<SettingsModalProps & { onPick: (id: LlmProvider) => void }> = ({ onPick, onSave, onSelectProvider }) => {
  const [local, setLocal] = useState<Awaited<ReturnType<typeof api.findLocalModels>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api.findLocalModels().then(
      (found) => live && setLocal(found),
      () => live && setLocal([])
    );
    return () => {
      live = false;
    };
  }, []);

  const running = local?.find((s) => s.models.length > 0) ?? local?.[0];
  const model = running?.models[0];
  const use = async () => {
    if (!running || !model) return;
    setBusy(true);
    setError(null);
    try {
      await onSave(running.id, { model });
      await onSelectProvider(running.id);
      onPick(running.id);
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  return (
    <div className="set-scroll set-easy">
      <h4>Your tutor needs an AI model</h4>
      <p className="set-note">It does the talking. Lumen remembers what you understand. Either of these is free to start with.</p>

      <section className="set-route">
        <h5>A free key from Google</h5>
        <p>Works on any computer, and is the one Lumen is tested with most. You need a Google account. What you say in a lesson goes to Google, which may use it to improve its products on the free plan.</p>
        <button type="button" className="btn-primary-sm" onClick={() => onPick("gemini")}>
          Set up Gemini
        </button>
      </section>

      <section className="set-route">
        <h5>A model on this computer</h5>
        <p>
          {!running
            ? "Private, and works without the internet. It needs a fairly powerful computer and a large download."
            : model
              ? `${running.label} is running here, with ${model}. Lessons stay on this computer. Small models make more mistakes.`
              : `${running.label} is running here, but none of its models can use Lumen's tools. Download one that says it supports tools.`}
        </p>
        {running && model ? (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void use()}>
            Use {running.label}
          </button>
        ) : (
          <button type="button" className="btn btn-sm" onClick={() => onPick(running?.id ?? "ollama")}>
            {running ? `Open ${running.label}'s settings` : "Set up Ollama"}
          </button>
        )}
        {error && (
          <p className="set-error" role="alert">
            {error}
          </p>
        )}
      </section>

      <p className="set-note">Have a key from Claude, OpenAI or someone else? Pick the name on the left.</p>
    </div>
  );
};

/** One provider's address, key and model. Remounted for each, so nothing typed
 *  for one is ever saved to another. */
const ProviderForm: React.FC<SettingsModalProps & { info: ProviderInfo; inUse: boolean }> = ({
  info,
  inUse,
  waiting,
  onSave,
  onDelete,
  onSelectProvider,
  onClose,
}) => {
  const [keyInput, setKeyInput] = useState("");
  const [model, setModel] = useState(info.model);
  const [baseUrl, setBaseUrl] = useState(info.base_url);
  const [models, setModels] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Forget and Remove change what is saved underneath the fields: follow it.
  useEffect(() => setModel(info.model), [info.model]);
  useEffect(() => setBaseUrl(info.base_url), [info.base_url]);

  const changes: ProviderSettings = {
    ...(keyInput.trim() && { key: keyInput.trim() }),
    ...(model.trim() !== info.model && { model: model.trim() }),
    ...(info.custom_url && baseUrl.trim() !== info.base_url && { baseUrl: baseUrl.trim() }),
  };
  const dirty = Object.keys(changes).length > 0;

  /** Run an action, showing what went wrong rather than swallowing it. */
  const attempt = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await action();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  const loadModels = async () => {
    const found = await api.listProviderModels(info.id);
    setModels(found);
    const count = offeredModels(found, "").length;
    setNote(count === 1 ? "1 model to choose from. Pick it, then Save." : `${count} models to choose from. Pick one, then Save.`);
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirty) return;
    attempt(async () => {
      await onSave(info.id, changes);
      setKeyInput("");
      // Still no model: show what there is to choose from.
      if (!model.trim()) await loadModels();
      else {
        // Saved either way; say so now if the key or the address is wrong,
        // not in the middle of the first lesson.
        const refused = await api.listProviderModels(info.id).then(
          () => null,
          (e) => String(e)
        );
        if (refused) setError(`Saved, but ${/^(Couldn't|That|No)/.test(refused) ? refused[0].toLowerCase() + refused.slice(1) : refused}`);
        else setNote("Saved.");
      }
    });
  };

  /** Save what was typed first, so the list comes from the right place. */
  const refresh = () =>
    attempt(async () => {
      if (dirty) {
        await onSave(info.id, changes);
        setKeyInput("");
      }
      await loadModels();
    });

  const keyHint = !info.takes_key
    ? ""
    : info.source === "env"
      ? `Read from ${info.env}.`
      : info.source === "keychain"
        ? "Saved in your system keychain."
        : `${info.needs_key ? "Not set. It" : "Optional. It"} goes in your system keychain, or in ${info.env}.`;

  const link = PROVIDER_LINKS[info.id];
  const offered = offeredModels(models, model);

  return (
    <form className="set-provider-form" onSubmit={save}>
      <div className="set-scroll">
        <header className={`set-hero ${inUse ? "is-lit" : ""}`}>
          <Mark id={info.id} size={30} />
          <div>
            <h4>{info.label}</h4>
            <span>{inUse ? "Your tutor" : info.configured ? "Ready to use" : "Not set up"}</span>
          </div>
          {info.configured && !inUse && (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => attempt(() => onSelectProvider(info.id))}>
              Use as tutor
            </button>
          )}
        </header>

        <p className="set-note">
          {info.needs_key && !["gemini", "anthropic"].includes(info.id) && (
            <>
              <em>Experimental:</em> not yet tried against {info.label}'s live service.{" "}
            </>
          )}
          {info.note}
        </p>
        {link && (
          <button type="button" className="set-link" onClick={() => api.openExternal(link)}>
            {info.takes_key ? "Get a key" : `Get ${info.label}`} <ArrowUpRight size={13} />
          </button>
        )}

        {info.custom_url && (
          <label className="set-field">
            <strong>Server address</strong>
            <input
              type="url"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://your-server/v1"
              spellCheck={false}
            />
          </label>
        )}

        {info.takes_key && (
          <label className="set-field">
            <strong>API key</strong>
            <input
              type="password"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder={info.source === "none" ? info.key_hint : "Paste a new key to replace it"}
              autoComplete="off"
            />
            <span>{keyHint}</span>
          </label>
        )}

        <div className="set-field">
          <strong id="set-model-label">Model</strong>
          <span className="set-field-line">
            <input
              aria-labelledby="set-model-label"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="Load the list, or type a model name"
              spellCheck={false}
            />
            <button type="button" className="btn btn-sm" disabled={busy} onClick={refresh}>
              Load models
            </button>
          </span>
          {models.length > 0 && (
            <div className="set-models" role="listbox" aria-label="Models this provider offers">
              {offered.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="option"
                  aria-selected={m === model}
                  // Show the one in use without the learner hunting for it.
                  ref={m === model ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
                  onClick={() => setModel(m)}
                >
                  {m}
                </button>
              ))}
              {offered.length === 0 && <span>No model matches. Your typed name can still be saved.</span>}
            </div>
          )}
        </div>
      </div>

      <footer className="set-actions">
        <button type="submit" className="btn-primary-sm" disabled={busy || !dirty}>
          {busy ? "Working..." : "Save"}
        </button>
        <span className={`set-status ${error ? "set-error" : ""}`} role={error ? "alert" : "status"}>
          {error ?? note}
        </span>
        {waiting && inUse && !dirty && !error && (
          <button type="button" className="btn-primary-sm set-go" disabled={busy} onClick={onClose}>
            Start my lesson
          </button>
        )}
        {(info.takes_key ? info.source === "keychain" : info.configured) && (
          <button
            type="button"
            className="btn btn-sm set-danger"
            disabled={busy}
            onClick={() => attempt(() => onDelete(info.id))}
          >
            <Trash2 size={12} /> {info.takes_key ? "Remove key" : "Forget"}
          </button>
        )}
      </footer>
    </form>
  );
};

const SHARES = [
  { key: "base", label: "Background", share: "60%" },
  { key: "panel", label: "Panels", share: "30%" },
  { key: "accent", label: "Buttons and links", share: "10%" },
] as const;

const SCENE_STARS = [
  { x: 88, y: 46, r: 3, c: "--k5000" },
  { x: 108, y: 26, r: 2.6, c: "--k3500" },
  { x: 128, y: 40, r: 3.4, c: "--k3500" },
  { x: 150, y: 22, r: 2.4, c: "--k1800" },
  { x: 156, y: 52, r: 2.4, c: "--k1000" },
];

/** The app in small, drawn in a theme's own colours: rail, headline, stars, message box. */
const ThemeScene: React.FC<{ theme: Trio & { mode?: Mode; text?: string } }> = ({ theme }) => (
  <svg
    className="theme-scene"
    viewBox="0 0 176 96"
    data-theme={modeOf(theme)}
    style={tokens(theme) as React.CSSProperties}
    aria-hidden="true"
  >
    <rect width="176" height="96" fill="var(--bg)" />
    <rect width="19" height="96" fill="var(--surface-raised)" />
    <circle cx="9.5" cy="13" r="4" fill="var(--accent)" />
    {[28, 38, 48].map((y) => (
      <rect key={y} x="5.5" y={y} width="8" height="2.4" rx="1.2" fill="var(--text-faint)" />
    ))}
    <text x="29" y="28" fill="var(--text)">
      Aa
    </text>
    <rect x="29" y="38" width="36" height="2.4" rx="1.2" fill="var(--text-soft)" />
    <rect x="29" y="45" width="26" height="2.4" rx="1.2" fill="var(--text-faint)" />
    <polyline points={SCENE_STARS.map((s) => `${s.x},${s.y}`).join(" ")} fill="none" stroke="var(--k2500)" strokeOpacity="0.55" />
    {SCENE_STARS.map((s) => (
      <g key={s.x} fill={`var(${s.c})`}>
        <circle cx={s.x} cy={s.y} r={s.r * 2.4} opacity="0.18" />
        <circle cx={s.x} cy={s.y} r={s.r} />
      </g>
    ))}
    <rect x="29.5" y="71.5" width="137" height="15" rx="7.5" fill="var(--surface-raised)" stroke="var(--line-strong)" />
    <circle cx="158" cy="79" r="4.6" fill="var(--accent)" />
  </svg>
);

/** Every theme, each shown as the app in its colours. */
const ThemePicker: React.FC<{ choice: Choice; onChoose: (c: Choice) => void }> = ({ choice, onChoose }) => {
  const cards = [...THEMES, { id: CUSTOM_ID, name: "Your own", ...choice.custom }];
  return (
    <div className="set-palettes">
      <h3>Theme</h3>
      <p>Each is three colours. The lights on the map keep their own.</p>
      <div className="set-palette-grid" role="group" aria-label="Theme">
        {cards.map((t) => {
          return (
            <button
              key={t.id}
              type="button"
              className={`set-palette ${choice.id === t.id ? "is-on" : ""}`}
              aria-pressed={choice.id === t.id}
              onClick={() => onChoose({ ...choice, id: t.id })}
            >
              <ThemeScene theme={t} />
              {t.name}
            </button>
          );
        })}
      </div>
      {choice.id === CUSTOM_ID && (
        <div className="set-mix">
          {SHARES.map(({ key, label, share }) => (
            <label key={key}>
              <input
                type="color"
                value={choice.custom[key]}
                onChange={(e) => onChoose({ id: CUSTOM_ID, custom: { ...choice.custom, [key]: e.target.value } })}
              />
              {label}
              <small>{share}</small>
            </label>
          ))}
          <p>A light background makes a light theme. Colours are adjusted if text would be hard to read.</p>
        </div>
      )}
    </div>
  );
};
