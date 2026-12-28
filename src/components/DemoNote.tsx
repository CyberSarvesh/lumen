import React from "react";
import { X } from "lucide-react";
import { api } from "../lib/tauri";

export const REPO = "https://github.com/CyberSarvesh/lumen";

/** What the browser demo is, for someone who followed a link to it. */
export const DemoNote: React.FC<{ onMixUp?: () => void; onTour: () => void; phone: boolean; onClose: () => void }> = ({ onMixUp, onTour, phone, onClose }) => (
  <div className="maya is-demo" role="note">
    <p>
      <strong>This is a demo of Lumen.</strong> Maya is a made-up learner, and the tutor's replies are scripted.
    </p>
    {/* The tour points at parts a phone doesn't show. */}
    {!phone && (
      <button type="button" className="btn-ghost-sm" onClick={onTour}>
        Show me around
      </button>
    )}
    {onMixUp && (
      <button type="button" className="btn btn-sm btn-primary" onClick={onMixUp}>
        See her mix-up
      </button>
    )}
    <button type="button" className="btn btn-sm" onClick={() => void api.openExternal(phone ? REPO : `${REPO}/releases/latest`)}>
      {phone ? "About Lumen" : "Get the app"}
    </button>
    <button type="button" className="rail-icon" onClick={onClose} aria-label="Close this message" title="Close">
      <X size={14} strokeWidth={1.6} />
    </button>
  </div>
);
