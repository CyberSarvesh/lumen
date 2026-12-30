// "See what it can draw": a page of drawings to turn and play with.
import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { GALLERY, linkTo, placeOf, type Kind } from "../lib/gallery";
import { normalize } from "../lib/visual";
import { send, SITE } from "../lib/sendLink";
import { api } from "../lib/tauri";
import { REPO } from "./DemoNote";
import { SubjectIcon } from "./SubjectIcon";
import { Visual } from "./Visual";

const NOT_HERE = "That one can't be drawn from a name alone. In the app, the tutor can draw almost any small molecule.";

export const Gallery: React.FC<{
  /** "#draw/molecule/water": which one to open on. */
  link: string;
  /** In the browser: each drawing has a link. */
  demo: boolean;
  onClose: () => void;
}> = ({ link, demo, onClose }) => {
  const [at, setAt] = useState(() => placeOf(link)!);
  const [typed, setTyped] = useState("");
  const [own, setOwn] = useState<{ text: string; source: string } | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const [said, setSaid] = useState("Share this one");
  const page = useRef<HTMLDivElement | null>(null);
  const { kind, example } = at;

  // Following a link while it is open.
  useEffect(() => setAt(placeOf(link)!), [link]);
  useEffect(() => {
    if (demo) window.history.replaceState(null, "", linkTo(at));
    setOwn(null);
    setTyped("");
    setWrong(null);
    setSaid("Share this one");
  }, [at, demo]);
  useEffect(() => {
    page.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const go = (k: Kind) => setAt({ kind: k, example: k.examples[0] });
  const make = (e: React.FormEvent) => {
    e.preventDefault();
    const text = typed.trim();
    if (!text || !kind.own) return;
    const source = JSON.stringify(kind.own.make(text));
    const read = normalize(source);
    setWrong(read.ok ? null : /needs "smiles"/.test(read.error) ? NOT_HERE : read.error);
    if (read.ok) setOwn({ text, source });
  };
  const source = own?.source ?? JSON.stringify(example.draw);

  return (
    <div className="gallery" role="dialog" aria-modal="true" aria-labelledby="gallery-title" ref={page} tabIndex={-1}>
      <div className="gallery-in">
        <header>
          <div>
            <h2 id="gallery-title">See what Lumen can draw</h2>
            <p>
              {demo
                ? "In the app, an AI tutor puts drawings like these in its replies, about whatever you ask. These are ready-made, so they work right here."
                : "The tutor puts drawings like these in its replies and your notes, about whatever you ask. These are ready-made, and need no AI model."}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <nav className="gallery-kinds" aria-label="Kinds of drawing">
          {GALLERY.map((k) => (
            <button key={k.id} type="button" aria-pressed={k === kind} onClick={() => go(k)}>
              <SubjectIcon subject={k.subject} size={17} /> {k.name}
            </button>
          ))}
        </nav>
        <main>
          <div className="preset-row" role="group" aria-label={kind.name}>
            {kind.examples.map((x) => (
              <button key={x.id} type="button" className={`chip-btn${!own && x === example ? " active" : ""}`} aria-pressed={!own && x === example} onClick={() => setAt({ kind, example: x })}>
                {x.name}
              </button>
            ))}
          </div>
          <p className="gallery-ask">{own ? (kind.id === "surface" ? `z = ${own.text.replace(/^z\s*=\s*/i, "")}` : own.text[0].toUpperCase() + own.text.slice(1)) : `“${example.ask}”`}</p>
          {/* A new key for each, so nothing of the last one is left behind. */}
          <Visual key={source} source={source} />
          <p className="gallery-about">{kind.about}</p>
          {kind.own && (
            <form className="gallery-own" onSubmit={make}>
              <label htmlFor="gallery-own">{kind.own.label}</label>
              <input id="gallery-own" className="mono-input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={kind.own.placeholder} maxLength={80} autoComplete="off" spellCheck={false} />
              <button type="submit" className="btn btn-sm" disabled={!typed.trim()}>
                Draw it
              </button>
              {wrong && (
                <p role="alert" className="gallery-wrong">
                  {wrong}
                </p>
              )}
            </form>
          )}
        </main>
        {demo && (
          <footer>
            {!own && (
              <button
                type="button"
                className="btn"
                aria-live="polite"
                onClick={() =>
                  send({ title: "Lumen", text: `${example.ask} Turn it and play with it:`, url: `${SITE}/${linkTo(at)}` }).then(
                    (how) => how !== "stopped" && setSaid(how === "copied" ? "Link copied" : "Sent"),
                    () => setSaid("Copy the address above")
                  )
                }
              >
                {said}
              </button>
            )}
            <button type="button" className="btn" onClick={onClose}>
              See the rest of Lumen
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void api.openExternal(`${REPO}/releases/latest`)}>
              Get the app
            </button>
          </footer>
        )}
      </div>
    </div>
  );
};
