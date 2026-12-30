import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { rangeFill, settles } from "../rangeFill";
import type { ComponentProps } from "../types";
import { chances, choose, END, ended, KNOWN, LONGEST, READ, T_MAX, T_MIN, toText, toWords, wasRead, write } from "./model";

const STARTS = ["The cat sat on the", "The old sailor", "The capital of Japan is", "The capital of Atlantis is"];
const SHOWN = 6;
const PAUSE = 420; // ms between words, slow enough to see each one chosen
const MOST = 12; // words in a start

const percent = (p: number) => (p === 0 ? "0%" : p < 0.01 ? "<1%" : `${Math.round(p * 100)}%`);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const NextWord: React.FC<ComponentProps> = ({ manifest, pendingAction, onActionHandled, onStateChange, onEmitEvent }) => {
  const [words, setWords] = useState(() => toWords(STARTS[0]));
  /** How many of them were given; the rest it wrote. */
  const [given, setGiven] = useState(words.length);
  const [temperature, setTemperature] = useState(1);
  /** Words still to write. */
  const [left, setLeft] = useState(0);
  const [typed, setTyped] = useState("");
  const [showRead, setShowRead] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [tutorCursor, setTutorCursor] = useState<string | null>(null);

  const ranked = useMemo(() => chances(words, temperature), [words, temperature]);
  const over = ended(words);
  const finished = words.at(-1) === END;
  const copied = finished && wasRead(words);
  const now = useRef({ words, temperature });
  now.current = { words, temperature };

  const begin = useCallback((text: string) => {
    const next = toWords(text).slice(0, MOST);
    while (next.at(-1) === END) next.pop();
    setLeft(0);
    setWords(next);
    setGiven(next.length);
    now.current.words = next;
  }, []);

  // One word at a time, so it can be watched.
  useEffect(() => {
    if (left <= 0) return;
    if (over) return setLeft(0);
    const id = setTimeout(() => {
      setWords([...words, choose(ranked, Math.random())]);
      setLeft(left - 1);
    }, PAUSE);
    return () => clearTimeout(id);
  }, [left, over, words, ranked]);

  useEffect(() => {
    onStateChange(manifest.id, {
      text: toText(words),
      temperature,
      likeliest: over ? [] : ranked.slice(0, SHOWN).map((c) => ({ word: c.word === END ? "(end of sentence)" : c.word, chance: Number(c.p.toFixed(3)) })),
      ended: over,
      copiedFromWhatItRead: finished ? copied : null,
    });
  }, [words, temperature, ranked, over, finished, copied, manifest.id, onStateChange]);

  const told = useRef("");
  useEffect(() => {
    const text = toText(words);
    if (!finished || words.length === given || told.current === text) return;
    told.current = text;
    onEmitEvent(manifest.id, "sentence_finished", { text, temperature: now.current.temperature, copiedFromWhatItRead: copied });
  }, [words, given, finished, copied, manifest.id, onEmitEvent]);

  useEffect(() => {
    if (!pendingAction || pendingAction.componentId !== manifest.id) return;
    const { action, args, id, replay } = pendingAction;
    let did: string | null = null;
    if (action === "set_text" && typeof args.text === "string") {
      begin(args.text);
      did = "Tutor began a sentence";
    } else if (action === "set_temperature" && typeof args.value === "number") {
      const t = clamp(args.value, T_MIN, T_MAX);
      setTemperature(t);
      now.current.temperature = t;
      did = `Tutor set temperature ${t.toFixed(1)}`;
    } else if (action === "write") {
      const count = clamp(Math.round(typeof args.count === "number" ? args.count : LONGEST), 1, LONGEST);
      if (replay) {
        const next = write(now.current.words, count, now.current.temperature, Math.random);
        setWords(next);
        now.current.words = next;
      } else setLeft(count);
      did = "Tutor let it write";
    } else if (action === "show_read" && typeof args.on === "boolean") {
      setShowRead(args.on);
      did = args.on ? "Tutor showed what it read" : "Tutor hid what it read";
    } else if (action === "annotate" && typeof args.text === "string") {
      setNote(args.text);
      did = "Tutor added a note";
    }
    if (did && !replay) {
      setTutorCursor(did);
      setTimeout(() => setTutorCursor(null), 1800);
    }
    onActionHandled(id);
  }, [pendingAction, manifest.id, onActionHandled, begin]);

  const start = (text: string) => {
    begin(text);
    onEmitEvent(manifest.id, "text_set", { text });
  };
  const pick = (word: string) => {
    setLeft(0);
    setWords([...words, word]);
    onEmitEvent(manifest.id, "word_picked", { word: word === END ? "(end of sentence)" : word, after: toText(words) });
  };
  const again = () => {
    setWords(words.slice(0, given));
    setLeft(LONGEST);
  };
  const rest = ranked.slice(SHOWN).reduce((a, c) => a + c.p, 0);

  return (
    <div className="component-card nw">
      <div className="component-header">
        <div>
          <span className="subject-pill subject-ai">AI</span>
          <h3>{manifest.title}</h3>
        </div>
        {tutorCursor && <span className="tutor-cursor-badge">✦ {tutorCursor}</span>}
      </div>

      <div className="component-toolbar">
        <div className="preset-row">
          {STARTS.map((s) => (
            <button key={s} type="button" className="chip-btn" onClick={() => start(s)}>
              {s}…
            </button>
          ))}
        </div>
        <form
          className="nw-input"
          onSubmit={(e) => {
            e.preventDefault();
            if (!typed.trim()) return;
            start(typed);
            setTyped("");
          }}
        >
          <input className="mono-input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Or start your own" aria-label="Start your own sentence" maxLength={90} />
          <button type="submit" className="btn-ghost-sm" disabled={!typed.trim()}>
            Use it
          </button>
        </form>
      </div>

      <div className="nw-stage">
        <p className="nw-text">
          {words.map((w, i) => {
            const cls = [i >= given && "nw-wrote", !KNOWN.has(w) && "nw-new"].filter(Boolean).join(" ");
            return (
              <React.Fragment key={i}>
                {i > 0 && w !== END && " "}
                <span className={cls || undefined} title={KNOWN.has(w) ? undefined : "Not in anything it read"}>
                  {i === 0 ? toText([w]) : w}
                </span>
              </React.Fragment>
            );
          })}
          {!over && <span className="nw-gap" aria-hidden="true" />}
        </p>
        <p className="nw-after" aria-live="polite">
          {!over
            ? "What could come next, and how likely it is. Pick one yourself, or let it write."
            : !finished
              ? "It lost its way, so it was stopped here."
              : copied
                ? "It read this exact sentence. Below is how likely each word was, as counted."
                : "This sentence is not in anything it read. It was put together word by word: below is how likely each one was, as counted."}
        </p>
        {over ? (
          <ol className="nw-trail" aria-label="How likely each word was when it was chosen">
            {words.slice(given).map((w, i) => {
              const before = chances(words.slice(0, given + i));
              return (
                <li key={i}>
                  <span>{w === END ? "end" : w}</span>
                  <small>{percent(before.find((c) => c.word === w)?.p ?? 0)}</small>
                </li>
              );
            })}
          </ol>
        ) : (
          <>
            <ul className="nw-list">
              {ranked.slice(0, SHOWN).map((c, i) => (
                <li key={i}>
                  <button type="button" className={`nw-word${c.p === 0 ? " is-none" : ""}`} onClick={() => pick(c.word)} disabled={left > 0}>
                    <span>{c.word === END ? "end here" : c.word}</span>
                    <span className="nw-bar" aria-hidden="true">
                      <i style={{ width: `${c.p * 100}%` }} />
                    </span>
                    <span className="nw-chance">{percent(c.p)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="nw-rest">
              {ranked.length - SHOWN} other words share {percent(rest)}
            </div>
          </>
        )}
      </div>

      <div className="component-controls">
        <div className="preset-row">
          {left > 0 ? (
            <button type="button" className="btn-primary-sm" onClick={() => setLeft(0)}>
              Stop
            </button>
          ) : (
            <button type="button" className="btn-primary-sm" onClick={over ? again : () => setLeft(LONGEST)}>
              {over ? "Write it again" : "Let it write"}
            </button>
          )}
          <button type="button" className="btn-ghost-sm" onClick={() => setLeft(1)} disabled={over || left > 0}>
            One word
          </button>
          <button
            type="button"
            className="btn-ghost-sm"
            disabled={words.length === given}
            onClick={() => {
              setLeft(0);
              setWords(words.slice(0, given));
            }}
          >
            Back to the start
          </button>
        </div>
        <div className="slider-group">
          <label>
            Temperature
            <span className="mono">
              {temperature.toFixed(1)} · {temperature <= 0.01 ? "always the likeliest" : temperature < 0.8 ? "careful" : temperature <= 1.2 ? "as it was counted" : "anything goes"}
            </span>
          </label>
          <input
            type="range"
            min={T_MIN}
            max={T_MAX}
            step={0.1}
            value={temperature}
            style={rangeFill(temperature, T_MIN, T_MAX)}
            onChange={(e) => setTemperature(parseFloat(e.target.value))}
            {...settles(() => onEmitEvent(manifest.id, "param_changed", { temperature: now.current.temperature }))}
            aria-label="Temperature"
          />
        </div>
        {note && <p className="nw-note">{note}</p>}
        <div className="nw-read">
          <button type="button" className="btn-ghost-sm" aria-expanded={showRead} onClick={() => setShowRead(!showRead)}>
            {showRead ? "Hide what it read" : `See all ${READ.length} sentences it read`}
          </button>
          {showRead && (
            <ul>
              {READ.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};

export default NextWord;
