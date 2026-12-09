import React, { useLayoutEffect, useRef, useState } from "react";
import { ArrowUp } from "lucide-react";

interface ComposerProps {
  placeholder: string;
  onSend: (text: string) => void;
  disabled?: boolean;
  /** Shown instead of the keyboard hint when disabled. */
  disabledHint?: string;
  /** Shown instead of the keyboard hint while idle (e.g. who is answering). */
  hint?: string;
  busy?: boolean;
  large?: boolean;
  /** One-tap replies shown above the field. */
  chips?: { label: string; text: string }[];
}

/** One writing field for the whole app: Enter sends, Shift+Enter breaks a line. */
export const Composer: React.FC<ComposerProps> = ({
  placeholder,
  onSend,
  disabled = false,
  disabledHint,
  hint,
  busy = false,
  large = false,
  chips,
}) => {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [text]);

  const send = () => {
    const t = text.trim();
    if (!t || disabled || busy) return;
    onSend(t);
    setText("");
  };

  return (
    <div className={`composer ${large ? "composer-large" : ""} ${disabled ? "is-disabled" : ""}`}>
      {chips && chips.length > 0 && (
        <div className={`composer-chips ${busy ? "is-busy" : ""}`} role="group" aria-label="Quick replies">
          {chips.map((c) => (
            <button
              key={c.label}
              type="button"
              className="composer-chip"
              disabled={disabled || busy}
              title={disabled ? disabledHint : c.text}
              onClick={() => onSend(c.text)}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}
      <div className="composer-field">
        <textarea
          ref={ref}
          rows={1}
          value={text}
          placeholder={placeholder}
          disabled={disabled}
          aria-label={placeholder}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
        />
        <button
          type="button"
          className="composer-send"
          onClick={send}
          disabled={disabled || busy || !text.trim()}
          aria-label="Send"
        >
          <ArrowUp size={18} strokeWidth={2.25} />
        </button>
      </div>
      <p className="composer-hint">
        {disabled && disabledHint
          ? disabledHint
          : busy
            ? "Lumen is writing…"
            : (hint ?? "Enter to send, Shift+Enter for a new line")}
      </p>
    </div>
  );
};
