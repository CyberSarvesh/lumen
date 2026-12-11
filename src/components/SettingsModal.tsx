// One window for everything that is set once: the tutor's model and key, the
// look, the learner's data, the keys, and what this is.
import React, { useEffect, useState } from "react";
import { Bot, Database, Info, Keyboard, Palette, Trash2, X } from "lucide-react";
import type { ApiKeyStatus, LlmProvider } from "../types/lumen";
import pkg from "../../package.json";

export type SettingsSection = "tutor" | "appearance" | "data" | "shortcuts" | "about";

interface SettingsModalProps {
  /** The browser preview has no tutor key or data folder to set. */
  desktop: boolean;
  status: ApiKeyStatus;
  storePath: string;
  theme: "night" | "day";
  onToggleTheme: () => void;
  onSave: (provider: LlmProvider, key: string) => Promise<void>;
  onDelete: (provider: LlmProvider) => Promise<void>;
  onSelectProvider: (provider: LlmProvider) => Promise<void>;
  onStartOver: () => void;
  onReplayTour: () => void;
  onClose: () => void;
}

const PROVIDERS: {
  id: LlmProvider;
  label: string;
  blurb: React.ReactNode;
  model: string;
  env: string;
  placeholder: string;
}[] = [
  {
    id: "gemini",
    label: "Gemini",
    blurb: (
      <>
        A free <strong>Google AI Studio</strong> Gemini key: no card needed.
      </>
    ),
    model: "gemini-3.5-flash",
    env: "GEMINI_API_KEY",
    placeholder: "AIzaSy...",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    blurb: (
      <>
        <em>Experimental.</em> A <strong>DeepSeek</strong> key from platform.deepseek.com:
        prepaid, and the cheapest for long study sessions.
      </>
    ),
    model: "deepseek-chat",
    env: "DEEPSEEK_API_KEY",
    placeholder: "sk-...",
  },
  {
    id: "anthropic",
    label: "Claude",
    blurb: (
      <>
        An <strong>Anthropic</strong> key: the strongest tutor, and the most expensive.
      </>
    ),
    model: "claude-sonnet-5-5",
    env: "ANTHROPIC_API_KEY",
    placeholder: "sk-ant-api03-...",
  },
];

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

const TutorPanel: React.FC<SettingsModalProps> = ({ status, onSave, onDelete, onSelectProvider }) => {
  const [provider, setProvider] = useState<LlmProvider>(status.provider || "gemini");
  const [keyInput, setKeyInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const info = PROVIDERS.find((p) => p.id === provider) ?? PROVIDERS[0];
  const key = status[provider];

  /** Run a key action, showing what went wrong rather than swallowing it. */
  const attempt = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (err) {
      setError(String(err));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const pick = (next: LlmProvider) => {
    setProvider(next);
    setKeyInput("");
    setError(null);
    setSaved(false);
    // A provider with a key already becomes the tutor straight away.
    if (status[next]?.configured) attempt(() => onSelectProvider(next));
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyInput.trim()) return;
    if (await attempt(() => onSave(provider, keyInput.trim()))) {
      setKeyInput("");
      setSaved(true);
    }
  };

  return (
    <>
      <h4>Tutor</h4>
      <div className="nav-tabs" role="group" aria-label="Model provider">
        {PROVIDERS.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`nav-tab ${provider === p.id ? "active" : ""}`}
            onClick={() => pick(p.id)}
          >
            {p.label} {status[p.id]?.configured ? "✓" : ""}
          </button>
        ))}
      </div>
      <p className="set-note">{info.blurb}</p>
      <Row title="Model" hint={<code className="mono">{status.provider === provider && status.configured ? status.model : info.model}</code>} />
      <Row
        title="API key"
        hint={
          key?.configured
            ? key.source === "env"
              ? `Read from ${info.env}.`
              : "Saved in your system keychain."
            : `Not set. It goes in your system keychain, or in ${info.env}.`
        }
      >
        {key?.source === "keychain" && (
          <button type="button" className="btn btn-sm set-danger" disabled={busy} onClick={() => attempt(() => onDelete(provider))}>
            <Trash2 size={12} /> Remove
          </button>
        )}
      </Row>
      <form className="set-form" onSubmit={save}>
        <input
          type="password"
          value={keyInput}
          onChange={(e) => {
            setKeyInput(e.target.value);
            setSaved(false);
          }}
          placeholder={key?.configured ? "Paste a new key to replace it" : info.placeholder}
          aria-label={`${info.label} API key`}
        />
        <button type="submit" className="btn-primary-sm" disabled={busy || !keyInput.trim()}>
          {busy ? "Saving..." : "Save"}
        </button>
      </form>
      {saved && <p className="set-note" role="status">Saved. {info.label} is your tutor now.</p>}
      {error && <p className="set-note set-error" role="alert">{error}</p>}
    </>
  );
};
