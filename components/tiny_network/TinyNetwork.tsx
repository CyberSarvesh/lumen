import React, { useEffect, useRef, useState } from "react";
import { Card, Choice, Slider, useFrames, useInstrument } from "../kit";
import type { ComponentProps } from "../types";
import { Field } from "./drawing/Field";
import { Scores } from "./drawing/Scores";
import { LAYOUT_NAMES, LAYOUTS, MOST_DOTS, MOST_NEURONS, MOST_PASSES } from "./model";
import { act, advance, start } from "./state";

const percent = (v: number) => `${Math.round(v * 100)}%`;
const GO = 400;

const TinyNetwork: React.FC<ComponentProps> = (props) => {
  const { manifest, onStateChange, onEmitEvent } = props;
  const { state, setState, latest, does, badge } = useInstrument(props, start, act);
  const { layout, dots, unseen, net, left, history, showNew, note } = state;
  const [warm, setWarm] = useState(true);
  const training = left > 0;
  const now = history.at(-1)!;
  useFrames(training, (dt) => setState((s) => advance(s, dt)));

  useEffect(() => {
    const s = latest.current;
    const last = s.history.at(-1)!;
    onStateChange(manifest.id, {
      layout: s.layout ?? "the learner's own dots",
      dots: s.dots.length,
      neurons: s.net.neurons,
      passes: s.net.passes,
      wrongOnItsDots: Number(last.seen.toFixed(3)),
      wrongOnNewDots: last.unseen === null ? null : Number(last.unseen.toFixed(3)),
      training: s.left > 0,
    });
  }, [layout, dots, training, net.neurons, training ? 0 : net.passes, latest, manifest.id, onStateChange]);

  const was = useRef(training);
  useEffect(() => {
    if (was.current && !training && latest.current.net.passes > 0) {
      const { passes, seen, unseen: fresh } = latest.current.history.at(-1)!;
      onEmitEvent(manifest.id, "training_finished", { passes, wrongOnItsDots: seen, wrongOnNewDots: fresh });
    }
    was.current = training;
  }, [training, latest, manifest.id, onEmitEvent]);

  const changed = () => onEmitEvent(manifest.id, "dots_changed", { dots: latest.current.dots.length });
  const said = dots.length === 0 ? "No dots yet." : `${dots.filter((d) => d.kind).length} warm dots and ${dots.filter((d) => !d.kind).length} cool ones.`;

  return (
    <Card
      manifest={manifest}
      badge={badge}
      note={note}
      toolbar={
        <>
          <div className="preset-row" role="group" aria-label="Dots">
            {LAYOUTS.map((l) => (
              <Choice key={l} on={layout === l} onClick={() => does("place_dots", { layout: l })}>
                {LAYOUT_NAMES[l]}
              </Choice>
            ))}
            <Choice on={layout === null} onClick={() => does("clear_dots")}>
              My own
            </Choice>
          </div>
          <div className="preset-row" role="group" aria-label="The dot you put down">
            <Choice on={warm} onClick={() => setWarm(true)}>
              <i className="tn-key is-warm" /> Warm
            </Choice>
            <Choice on={!warm} onClick={() => setWarm(false)}>
              <i className="tn-key is-cool" /> Cool
            </Choice>
          </div>
        </>
      }
      controls={
        <>
          <div className="preset-row">
            <button type="button" className="btn-primary-sm" disabled={!dots.length || (!training && net.passes >= MOST_PASSES)} onClick={() => does(training ? "stop_training" : "train", { passes: GO })}>
              {training ? "Stop" : net.passes ? "Train more" : "Train"}
            </button>
            <button type="button" className="btn-ghost-sm" disabled={!dots.length || training || net.passes >= MOST_PASSES} onClick={() => does("train", { passes: 10 })}>
              10 passes
            </button>
            <button type="button" className="btn-ghost-sm" disabled={net.passes === 0} onClick={() => does("forget")}>
              Start again
            </button>
            {unseen.length > 0 && (
              <button type="button" className="btn-ghost-sm" aria-pressed={showNew} onClick={() => does("show_new_dots", { on: !showNew })}>
                {showNew ? "Hide the new dots" : "Show the new dots"}
              </button>
            )}
          </div>
          <Slider
            label="Neurons"
            says={net.neurons ? String(net.neurons) : "0, a straight line only"}
            value={net.neurons}
            min={0}
            max={MOST_NEURONS}
            onChange={(count) => does("set_neurons", { count })}
            onSettled={() => onEmitEvent(manifest.id, "param_changed", { neurons: latest.current.net.neurons })}
          />
        </>
      }
    >
      <div className="tn-stage">
        <Field
          net={net}
          dots={dots}
          others={showNew ? unseen : []}
          label={said}
          onPut={(x, y) => {
            does("add_dot", { x, y, warm });
            changed();
          }}
          onTake={(index) => {
            does("take_dot", { index });
            changed();
          }}
        />
        <div className="tn-side">
          <dl className="tn-marks">
            <div>
              <dt>
                <i className="tn-stroke" /> Wrong on its {dots.length} dots
              </dt>
              <dd>{dots.length ? percent(now.seen) : "–"}</dd>
            </div>
            <div className="is-new">
              <dt>
                <i className="tn-stroke" /> {unseen.length ? `Wrong on ${unseen.length} new ones` : "No new dots to test on"}
              </dt>
              <dd>{now.unseen === null ? "–" : percent(now.unseen)}</dd>
            </div>
          </dl>
          <Scores history={history} />
          <p className="tn-say" aria-live="polite">
            {dots.length >= MOST_DOTS
              ? "That's as many dots as fit."
              : !dots.length
                ? "Click in the square to put dots down, some warm and some cool."
                : training
                  ? "Learning from every dot, again and again."
                  : net.passes === 0
                    ? "Untrained: it is only guessing."
                    : `After ${net.passes} passes over its dots.`}
          </p>
        </div>
      </div>
    </Card>
  );
};

export default TinyNetwork;
