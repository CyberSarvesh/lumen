// A first-run walk around the map: five stops, each a soft spotlight on the
// thing it explains. Shown once (lumen.toured); the palette can replay it.
import React, { useCallback, useEffect, useLayoutEffect, useState } from "react";

import { TOURED_KEY } from "../lib/toured";

interface Stop {
  target: string | null;
  title: string;
  body: string;
}

const STOPS: Stop[] = [
  {
    target: null,
    title: "This is your map of understanding",
    body: "Every star is an idea. The brighter and whiter it burns, the better you know it. Lines run from what an idea rests on to what it opens up.",
  },
  {
    target: ".lens-group",
    title: "Lenses",
    body: "Look at the same map four ways: how well you know each idea, what you're ready to learn next, what's fading, and where wrong ideas cast shadows. Keys 1 to 4.",
  },
  {
    target: ".layout-group",
    title: "Layouts",
    body: "Radiant puts what you know at the centre. Constellation groups ideas by subject. Ladder stacks them by what has to come first.",
  },
  {
    target: ".map-dock",
    title: "Ask, or pick a star",
    body: "Click any idea to see what it rests on, what it unlocks and what happens if you learn it. Or just type what you want to understand.",
  },
  {
    target: ".rail-items",
    title: "Lesson and notes",
    body: "Lessons happen here, with live instruments and checks that light up your map as you go. Each session is written up in your notes. Ctrl+K finds anything.",
  },
];

export const WelcomeTour: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [stops, setStops] = useState(STOPS);
  const stop = stops[i];

  // An empty map has no lenses yet: leave out a stop whose part isn't on screen.
  // Looked up again at each step, since the map may still be filling at the first.
  useLayoutEffect(() => {
    setStops(STOPS.filter((s) => !s.target || document.querySelector(s.target)));
  }, [i]);

  const finish = useCallback(() => {
    localStorage.setItem(TOURED_KEY, "1");
    onDone();
  }, [onDone]);

  useLayoutEffect(() => {
    const measure = () => {
      const el = stop.target ? document.querySelector(stop.target) : null;
      setRect(el ? el.getBoundingClientRect() : null);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [stop]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      else if (e.key === "ArrowRight" || e.key === "Enter") i < stops.length - 1 ? setI(i + 1) : finish();
      else if (e.key === "ArrowLeft" && i > 0) setI(i - 1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [i, stops, finish]);

  const pad = 8;
  const hole = rect
    ? { left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }
    : null;

  // Place the card beside the spotlight, on whichever side has room.
  const W = 320;
  let pos: React.CSSProperties = { left: "50%", top: "50%", transform: "translate(-50%, -50%)" };
  if (hole) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (hole.left + hole.width + W + 24 < vw) pos = { left: hole.left + hole.width + 16, top: Math.min(vh - 220, Math.max(16, hole.top)) };
    else if (hole.top + hole.height + 220 < vh) pos = { left: Math.min(vw - W - 16, Math.max(16, hole.left)), top: hole.top + hole.height + 14 };
    else pos = { left: Math.min(vw - W - 16, Math.max(16, hole.left)), top: Math.max(16, hole.top - 214) };
  }

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label="Welcome to Lumen">
      <div
        className={`tour-hole ${hole ? "" : "is-none"}`}
        style={hole ?? { left: "50%", top: "50%", width: 0, height: 0 }}
        aria-hidden="true"
      />
      <div className="tour-card" style={{ ...pos, width: W }} key={i}>
        <p className="tour-step">
          {i + 1} / {stops.length}
        </p>
        <h2>{stop.title}</h2>
        <p>{stop.body}</p>
        <div className="tour-actions">
          <button type="button" className="link-btn" onClick={finish}>
            Skip
          </button>
          <span className="tour-dots" aria-hidden="true">
            {stops.map((_, k) => (
              <i key={k} className={k === i ? "is-on" : ""} />
            ))}
          </span>
          {i > 0 && (
            <button type="button" className="btn btn-sm btn-quiet" onClick={() => setI(i - 1)}>
              Back
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm btn-primary"
            autoFocus
            onClick={() => (i < stops.length - 1 ? setI(i + 1) : finish())}
          >
            {i < stops.length - 1 ? "Next" : "Start exploring"}
          </button>
        </div>
      </div>
    </div>
  );
};
