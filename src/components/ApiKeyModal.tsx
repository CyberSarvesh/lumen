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

  const selectedInfo = provider === "gemini" ? status.gemini : status.anthropic;

  const handleProviderTab = async (next: LlmProvider) => {
    setProvider(next);
    setKeyInput("");
    setError(null);
    const info = next === "gemini" ? status.gemini : status.anthropic;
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
          <button
            type="button"
            className={`nav-tab ${provider === "gemini" ? "active" : ""}`}
            style={{ flex: 1, justifyContent: "center" }}
            onClick={() => handleProviderTab("gemini")}
          >
            Google AI Studio {status.gemini?.configured ? "✓" : ""}
          </button>
          <button
            type="button"
            className={`nav-tab ${provider === "anthropic" ? "active" : ""}`}
            style={{ flex: 1, justifyContent: "center" }}
            onClick={() => handleProviderTab("anthropic")}
          >
            Anthropic Claude {status.anthropic?.configured ? "✓" : ""}
          </button>
        </div>

        <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.5 }}>
          {provider === "gemini" ? (
            <>
              Use your free <strong>Google AI Studio</strong> Gemini API key (default model{" "}
              <code className="mono">gemini-2.5-flash</code>). Stored securely in your OS keychain
              or read from <code className="mono">GEMINI_API_KEY</code>.
            </>
          ) : (
            <>
              Use your <strong>Anthropic</strong> API key (default model{" "}
              <code className="mono">claude-sonnet-4-20250514</code>). Stored securely in your OS
              keychain or read from <code className="mono">ANTHROPIC_API_KEY</code>.
            </>
          )}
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
            placeholder={provider === "gemini" ? "AIzaSy..." : "sk-ant-api03-..."}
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
