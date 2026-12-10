import React, { useState } from "react";
import { KeyRound, Trash2 } from "lucide-react";
import type { ApiKeyStatus, LlmProvider } from "../types/lumen";

interface ApiKeyModalProps {
  status: ApiKeyStatus;
  storePath: string;
  onSave: (provider: LlmProvider, key: string) => Promise<void>;
  onDelete: (provider: LlmProvider) => Promise<void>;
  onSelectProvider: (provider: LlmProvider) => Promise<void>;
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

export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({
  status,
  storePath,
  onSave,
  onDelete,
  onSelectProvider,
  onClose,
}) => {
  const [provider, setProvider] = useState<LlmProvider>(status.provider || "gemini");
  const [keyInput, setKeyInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const info = PROVIDERS.find((p) => p.id === provider) ?? PROVIDERS[0];

  const selectedInfo = status[provider];

  const handleProviderTab = async (next: LlmProvider) => {
    setProvider(next);
    setKeyInput("");
    setError(null);
    const info = status[next];
    if (info?.configured) {
      try {
        await onSelectProvider(next);
      } catch (err) {
        setError(String(err));
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyInput.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(provider, keyInput.trim());
      setKeyInput("");
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <KeyRound size={18} style={{ color: "var(--accent-warm)" }} />
          <h3>Lumen Settings</h3>
        </div>

        <div className="nav-tabs" style={{ width: "100%" }}>
          {PROVIDERS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`nav-tab ${provider === p.id ? "active" : ""}`}
              style={{ flex: 1, justifyContent: "center", whiteSpace: "nowrap" }}
              onClick={() => handleProviderTab(p.id)}
            >
              {p.label} {status[p.id]?.configured ? "✓" : ""}
            </button>
          ))}
        </div>

        <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.5 }}>
          {info.blurb} Default model <code className="mono">{info.model}</code>. Stored securely
          in your OS keychain or read from <code className="mono">{info.env}</code>.
        </p>

        <div style={{ fontSize: 12, padding: "8px 10px", borderRadius: 8, background: "var(--bg-surface)" }}>
          <div>
            <strong>Active:</strong>{" "}
            <span className="mono">
              {status.configured ? `${status.provider} (${status.model})` : "Not configured"}
            </span>
          </div>
          <div style={{ marginTop: 4 }}>
            <strong>Selected key:</strong>{" "}
            <span className="mono">
              {selectedInfo?.configured ? `Configured (${selectedInfo.source})` : "Not set"}
            </span>
          </div>
          <div style={{ marginTop: 4 }}>
            <strong>Relate store:</strong> <span className="mono">{storePath}</span>
          </div>
        </div>

        <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <input
            type="password"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder={info.placeholder}
            autoFocus
          />
          {error && <div style={{ color: "var(--accent-danger)", fontSize: 12 }}>{error}</div>}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            {selectedInfo?.source === "keychain" ? (
              <button
                type="button"
                className="btn-ghost-sm"
                style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "var(--accent-danger)" }}
                onClick={async () => {
                  await onDelete(provider);
                }}
              >
                <Trash2 size={12} /> Remove key
              </button>
            ) : (
              <span />
            )}
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn-ghost-sm" onClick={onClose}>
                Close
              </button>
              <button type="submit" className="btn-primary-sm" disabled={saving || !keyInput.trim()}>
                {saving ? "Saving..." : "Save to Keychain"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
