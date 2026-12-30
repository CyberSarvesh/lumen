import React, { useState } from "react";
import { X } from "lucide-react";
import { send } from "../lib/sendLink";
import { api } from "../lib/tauri";

export const REPO = "https://github.com/CyberSarvesh/lumen";

/** What the browser demo is, for someone who followed a link to it. */
export const DemoNote: React.FC<{ onMixUp?: () => void; onFirst: () => void; onDrawings: () => void; phone: boolean; onClose: () => void }> = ({ onMixUp, onFirst, onDrawings, phone, onClose }) => (
  <div className="maya is-demo" role="note">
    <p>
      <strong>This is a demo of Lumen.</strong> Maya is a made-up learner, and the tutor's replies are scripted.{" "}
      <button type="button" className="link-btn" onClick={onDrawings}>
        See what it can draw
      </button>
    </p>
    <button type="button" className="btn btn-sm btn-primary" onClick={onFirst}>
      Light your first star
    </button>
    {onMixUp && (
      <button type="button" className="btn btn-sm" onClick={onMixUp}>
        See her mix-up
      </button>
    )}
    {phone ? (
      <SendHome />
    ) : (
      <button type="button" className="btn btn-sm" onClick={() => void api.openExternal(`${REPO}/releases/latest`)}>
        Get the app
      </button>
    )}
    <button type="button" className="rail-icon" onClick={onClose} aria-label="Close this message" title="Close">
      <X size={14} strokeWidth={1.6} />
    </button>
  </div>
);

/** The app is for a computer, so a phone can pass it on to one: by its share sheet, or by copying the link. */
export const SendHome: React.FC = () => {
  const [said, setSaid] = useState("Send to my computer");
  return (
    <button
      type="button"
      className="btn btn-sm"
      aria-live="polite"
      onClick={() =>
        send({ title: "Lumen", text: "Lumen, a tutor that shows what you understand as a map of light. The app is for a computer:" }).then(
          (how) => how !== "stopped" && setSaid(how === "copied" ? "Link copied" : "Sent"),
          () => setSaid("Look for lumen.sarveshmohite.me")
        )
      }
    >
      {said}
    </button>
  );
};
