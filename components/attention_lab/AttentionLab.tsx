import React, { useEffect, useMemo } from "react";
import { Card, Choice, useInstrument, type Act } from "../kit";
import type { ComponentProps } from "../types";
import { looks, sentenceOf, SENTENCES, wanted } from "./model";

interface State {
  sentence: string;
  /** The word looking, by its place. */
  from: number;
  look: 1 | 2;
  onlyBack: boolean;
  note: string | null;
}

const start = (): State => ({ sentence: "tired", from: sentenceOf("tired").from, look: 2, onlyBack: false, note: null });

const act: Act<State> = (s, action, args) => {
  switch (action) {
    case "set_sentence": {
      const next = SENTENCES.find((x) => x.id === args.sentence);
      return next ? { ...s, sentence: next.id, from: next.from } : s;
    }
    case "look_from": {
      const { words } = sentenceOf(s.sentence);
      if (typeof args.at === "number") return { ...s, from: args.at };
      const at = words.findIndex((w) => w.toLowerCase() === String(args.word).trim().toLowerCase());
      return at < 0 ? s : { ...s, from: at };
    }
    case "show_look":
      return args.which === 1 || args.which === 2 ? { ...s, look: args.which } : s;
    case "only_look_back":
      return typeof args.on === "boolean" ? { ...s, onlyBack: args.on } : s;
    case "annotate":
      return typeof args.text === "string" ? { ...s, note: args.text } : s;
    default:
      return s;
  }
};

const percent = (v: number) => `${Math.round(v * 100)}%`;
/** One of each pair, by the word that differs. */
const TOPICS = [
  { id: "tired", label: "What is “it”?" },
  { id: "river", label: "Which bank?" },
  { id: "keys", label: "“Is” or “are”?" },
];

const AttentionLab: React.FC<ComponentProps> = (props) => {
  const { manifest, onStateChange, onEmitEvent } = props;
  const { state, does, badge } = useInstrument(props, start, act);
  const { words, pair } = sentenceOf(state.sentence);
  const both = useMemo(() => looks(words, state.onlyBack), [words, state.onlyBack]);
  const { seeks, weights } = both[state.look - 1];
  const row = weights[state.from];
  const best = row.map((share, i) => ({ share, i })).sort((a, b) => b.share - a.share);
  const other = sentenceOf(pair).words;
  /** The words that change between the pair. */
  const swap = words.length === other.length ? words.map((w, i) => (w === other[i] ? null : other[i])).filter(Boolean).join(" and ") : other.find((w) => w === "river" || w === "money")!;

  useEffect(() => {
    onStateChange(manifest.id, {
      sentence: words.join(" "),
      word: words[state.from],
      look: state.look,
      onlyBack: state.onlyBack,
      looksMostAt: best.slice(0, 4).map(({ share, i }) => ({ word: words[i], share: Number(share.toFixed(2)) })),
    });
    // `best` follows from the rest.
  }, [words, state.from, state.look, state.onlyBack, manifest.id, onStateChange]);

  const open = (id: string) => {
    does("set_sentence", { sentence: id });
    onEmitEvent(manifest.id, "sentence_changed", { sentence: sentenceOf(id).words.join(" ") });
  };
  const torn = best[1].share > best[0].share * 0.6;
  const isSelf = best[0].i === state.from;
  const want = wanted(seeks[state.from]);

  return (
    <Card
      manifest={manifest}
      badge={badge}
      note={state.note}
      toolbar={
        <>
          <div className="preset-row" role="group" aria-label="Sentence">
            {TOPICS.map((t) => (
              <Choice key={t.id} on={t.id === state.sentence || t.id === pair} onClick={() => open(t.id)}>
                {t.label}
              </Choice>
            ))}
          </div>
          <button type="button" className="btn-ghost-sm" onClick={() => open(pair)}>
            Try it with “{swap}”
          </button>
        </>
      }
      controls={
        <>
          <div className="preset-row" role="group" aria-label="Look">
            <Choice on={state.look === 1} onClick={() => does("show_look", { which: 1 })}>
              First look
            </Choice>
            <Choice on={state.look === 2} onClick={() => does("show_look", { which: 2 })}>
              Second look
            </Choice>
          </div>
          <label className="toggle-control">
            <input type="checkbox" checked={state.onlyBack} onChange={(e) => does("only_look_back", { on: e.target.checked })} /> Only look back, as a chatbot does
          </label>
          <p className="kit-foot">The sums are the real ones. The numbers behind each word were set by hand here; a real model learns thousands for each.</p>
        </>
      }
    >
      <p className="at-words" role="group" aria-label="The sentence. Choose a word to see what it looks at.">
        {words.map((w, i) => {
          const hidden = state.onlyBack && i > state.from;
          return (
            <button
              key={i}
              type="button"
              className={`at-word${i === state.from ? " is-from" : ""}${hidden ? " is-hidden" : ""}`}
              style={{ ["--look" as string]: row[i] }}
              aria-pressed={i === state.from}
              aria-label={`${w}, ${hidden ? "can't be seen from here" : `looked at ${percent(row[i])}`}`}
              onClick={() => {
                does("look_from", { at: i });
                onEmitEvent(manifest.id, "word_chosen", { word: w });
              }}
            >
              <span>{w}</span>
              <small>{hidden ? "" : row[i] >= 0.01 ? percent(row[i]) : "<1%"}</small>
            </button>
          );
        })}
      </p>
      <p className="at-say" aria-live="polite">
        {want && (
          <>
            The word “{words[state.from]}” is looking for {want}.{" "}
          </>
        )}
        {torn ? (
          <>
            It is torn: <strong>{words[best[0].i]}</strong> {percent(best[0].share)}, <strong>{words[best[1].i]}</strong> {percent(best[1].share)}.
          </>
        ) : isSelf ? (
          "It finds nothing that fits better than itself."
        ) : (
          <>
            It looks most at <strong>{words[best[0].i]}</strong>.
          </>
        )}
      </p>
    </Card>
  );
};

export default AttentionLab;
