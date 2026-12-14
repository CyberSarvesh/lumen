// One window for everything that is set once: the tutor's model and key, the
// look, the learner's data, the keys, and what this is.
import React, { useEffect, useState } from "react";
import { Bot, Database, Info, Keyboard, Palette, Trash2, X } from "lucide-react";
import type { ApiKeyStatus, LlmProvider, ProviderInfo, ProviderSettings } from "../types/lumen";
import { api } from "../lib/tauri";
import pkg from "../../package.json";

export type SettingsSection = "tutor" | "appearance" | "data" | "shortcuts" | "about";

interface SettingsModalProps {
  /** The browser preview has no tutor key or data folder to set. */
  desktop: boolean;
  status: ApiKeyStatus;
  storePath: string;
  theme: "night" | "day";
  onToggleTheme: () => void;
  onSave: (provider: LlmProvider, settings: ProviderSettings) => Promise<void>;
  onDelete: (provider: LlmProvider) => Promise<void>;
  onSelectProvider: (provider: LlmProvider) => Promise<void>;
  onStartOver: () => void;
  onReplayTour: () => void;
  onClose: () => void;
}

const SECTIONS: { id: SettingsSection; label: string; Icon: typeof Bot; desktopOnly?: boolean }[] = [
  { id: "tutor", label: "Tutor", Icon: Bot, desktopOnly: true },
  { id: "appearance", label: "Appearance", Icon: Palette },
  { id: "data", label: "Your data", Icon: Database, desktopOnly: true },
  { id: "shortcuts", label: "Shortcuts", Icon: Keyboard },
  { id: "about", label: "About", Icon: Info },
];

const SHORTCUTS: [string, string][] = [
  ["Ctrl+K", "Find an idea or a note"],
  ["Ctrl+1  2  3", "Map, Lesson, Notes"],
  ["Ctrl+N", "New note"],
  ["Ctrl+E", "Read or edit a note"],
  ["Ctrl+,", "Settings"],
  ["Enter", "Send to the tutor"],
  ["Shift+Enter", "New line"],
  ["1 to 4", "Change the map's lens"],
  ["?", "Every map key (on the map)"],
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
  const { desktop, status, storePath, theme, onClose } = props;
  const sections = SECTIONS.filter((s) => desktop || !s.desktopOnly);
  const [section, setSection] = useState<SettingsSection>(sections[0].id);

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
          <button type="button" className="rail-icon" onClick={onClose} aria-label="Close settings" title="Close  Esc">
            <X size={16} strokeWidth={1.6} />
          </button>
        </header>
        <nav className="set-nav" aria-label="Settings sections">
          {sections.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className={section === id ? "is-on" : ""}
              aria-current={section === id}
              onClick={() => setSection(id)}
            >
              <Icon size={16} strokeWidth={1.6} />
              {label}
            </button>
          ))}
        </nav>
        <section className="set-body">
          {section === "tutor" && <TutorPanel {...props} />}

          {section === "appearance" && (
            <>
              <h4>Appearance</h4>
              <Row title="Light" hint="Night is the map at its best; daylight is easier in a bright room.">
                <div className="nav-tabs">
                  {(["night", "day"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={`nav-tab ${theme === t ? "active" : ""}`}
                      onClick={() => theme !== t && props.onToggleTheme()}
                    >
                      {t === "night" ? "Night" : "Daylight"}
                    </button>
                  ))}
                </div>
              </Row>
              <Row title="Welcome tour" hint="Five short stops around the map.">
                <button type="button" className="btn btn-sm" onClick={props.onReplayTour}>
                  Take the tour
                </button>
              </Row>
            </>
          )}

          {section === "data" && (
            <>
              <h4>Your data</h4>
              <Row title="Where it is kept" hint={<code className="mono set-path">{folder}</code>}>
                <button type="button" className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(folder)}>
                  Copy
                </button>
              </Row>
              <Row
                title="Start over"
                hint="Erase the map and progress, then begin from scratch or with the sample. Your notes stay."
              >
                <button type="button" className="btn btn-sm set-danger" onClick={props.onStartOver}>
                  Start over…
                </button>
              </Row>
              <p className="set-note">
                Everything stays on this computer. What you say to the tutor is sent to the model provider you chose.
              </p>
            </>
          )}

          {section === "shortcuts" && (
            <>
              <h4>Shortcuts</h4>
              {SHORTCUTS.map(([keys, what]) => (
                <div className="set-key" key={keys}>
                  <span>{what}</span>
                  <kbd>{keys}</kbd>
                </div>
              ))}
            </>
          )}

          {section === "about" && (
            <>
              <h4>About</h4>
              <Row title={`Lumen ${pkg.version}`} hint="A tutor that remembers how your understanding is connected." />
              <Row title="Open source" hint="MIT license." />
              <Row title="Built on" hint="Relate by Neo4j, Tauri and React." />
              {desktop && <Row title="Active model" hint={status.configured ? status.model : "No key yet"} />}
            </>
          )}
        </section>
      </div>
    </div>
  );
};

const TutorPanel: React.FC<SettingsModalProps> = (props) => {
  const { status, onSelectProvider } = props;
  const [picked, setPicked] = useState<LlmProvider>(status.provider);
  const [error, setError] = useState<string | null>(null);
  const info = status.providers.find((p) => p.id === picked) ?? status.providers[0];

  const pick = (next: ProviderInfo) => {
    setPicked(next.id);
    setError(null);
    // A provider that is ready already becomes the tutor straight away.
    if (next.configured) onSelectProvider(next.id).catch((err) => setError(String(err)));
  };

  return (
    <>
      <h4>Tutor</h4>
      <div className="set-providers" role="group" aria-label="Model provider">
        {status.providers.map((p) => {
          const inUse = status.configured && status.provider === p.id;
          return (
            <button
              key={p.id}
              type="button"
              className={`set-provider ${info?.id === p.id ? "is-on" : ""}`}
              aria-pressed={info?.id === p.id}
              onClick={() => pick(p)}
            >
              <span>{p.label}</span>
              <small>{inUse ? "In use" : p.configured ? "Ready" : p.takes_key ? "" : "Local"}</small>
            </button>
          );
        })}
      </div>
      {error && <p className="set-note set-error" role="alert">{error}</p>}
      {info && <ProviderForm key={info.id} info={info} {...props} />}
    </>
  );
};

/** One provider's address, key and model. Remounted for each, so nothing typed
 *  for one is ever saved to another. */
const ProviderForm: React.FC<SettingsModalProps & { info: ProviderInfo }> = ({ info, onSave, onDelete }) => {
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
    setNote(`${found.length} ${found.length === 1 ? "model" : "models"} found. Pick one, then Save.`);
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirty) return;
    attempt(async () => {
      await onSave(info.id, changes);
      setKeyInput("");
      // Still no model: show what there is to choose from.
      if (!model.trim()) await loadModels();
      else setNote("Saved.");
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

  return (
    <form className="set-provider-form" onSubmit={save}>
      <p className="set-note">
        {info.needs_key && !["gemini", "anthropic"].includes(info.id) && (
          <>
            <em>Experimental:</em> not yet tried against {info.label}'s live service.{" "}
          </>
        )}
        {info.note}
      </p>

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

      <label className="set-field">
        <strong>Model</strong>
        <span className="set-field-line">
          <input
            list={`models-${info.id}`}
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder="Load the list, or type a model name"
            spellCheck={false}
          />
          <button type="button" className="btn btn-sm" disabled={busy} onClick={refresh}>
            Load models
          </button>
        </span>
        <datalist id={`models-${info.id}`}>
          {models.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </label>

      {models.length > 0 && (
        <select
          className="set-models"
          aria-label="Models this provider offers"
          size={Math.min(6, Math.max(2, models.length))}
          value={model}
          onChange={(e) => setModel(e.target.value)}
        >
          {models.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      )}

      <div className="set-actions">
        <button type="submit" className="btn-primary-sm" disabled={busy || !dirty}>
          {busy ? "Working..." : "Save"}
        </button>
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
      </div>
      {note && <p className="set-note" role="status">{note}</p>}
      {error && <p className="set-note set-error" role="alert">{error}</p>}
    </form>
  );
};
