import React, { useEffect } from "react";
import { Card, Choice, Readout, Slider, useFrames, useInstrument } from "../kit";
import type { ComponentProps } from "../types";
import { act, CORK, crest, first, height, LIMITS, second, SPEED, start, swing, WIDE, type State } from "./model";

const [W, H] = [640, 230];
const [KX, KY] = [W / WIDE, 95];
const MID = H / 2;
const line = (f: (x: number) => number) => Array.from({ length: 161 }, (_, i) => (i / 160) * WIDE).map((x, i) => `${i ? "L" : "M"}${(x * KX).toFixed(1)} ${(MID - f(x) * KY).toFixed(1)}`).join("");

const Water: React.FC<{ s: State }> = ({ s }) => {
  const top = line((x) => height(s, x));
  const at = MID - height(s, CORK) * KY;
  const reach = swing(s) * KY;
  // The marked top, which starts again at the left once it has left the picture.
  const run = WIDE - s.length / 4;
  const mark = s.length / 4 + ((SPEED * s.t) % run);
  return (
    <svg className="wv-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`A wave moving right. The cork is ${Math.abs(height(s, CORK)).toFixed(2)} metres ${height(s, CORK) >= 0 ? "above" : "below"} the middle.`}>
      <line className="wv-mid" x1={0} x2={W} y1={MID} y2={MID} />
      <path className="wv-water" d={`${top}L${W} ${H}L0 ${H}Z`} />
      {s.second && <path className="wv-part" d={line((x) => first(s, x))} />}
      {s.second && <path className="wv-part is-second" d={line((x) => second(s, x))} />}
      <path className="wv-top" d={top} />
      {!s.second && (
        <g className="wv-mark" transform={`translate(${mark * KX} ${MID - s.size * KY - 12})`}>
          <path d="M-6 -7L6 -7L0 1Z" />
          <text y={-13} textAnchor="middle">
            this top
          </text>
        </g>
      )}
      <path className="wv-track" d={`M${CORK * KX - 16} ${MID - reach}h32M${CORK * KX} ${MID - reach}V${MID + reach}M${CORK * KX - 16} ${MID + reach}h32`} />
      <g className="wv-cork" transform={`translate(${CORK * KX} ${at})`}>
        <rect x={-9} y={-9} width={18} height={14} rx={4} />
      </g>
    </svg>
  );
};

const WaveLab: React.FC<ComponentProps> = (props) => {
  const { manifest, onStateChange, onEmitEvent } = props;
  const { state, setState, latest, does, badge } = useInstrument(props, start, act);
  const { size, length, second: two, size2, shift, opposite, t, playing, note } = state;
  useFrames(playing, (dt) => setState((s) => ({ ...s, t: s.t + dt })));

  useEffect(() => {
    const s = latest.current;
    const two = (v: number) => Number(v.toFixed(2));
    onStateChange(manifest.id, {
      size: s.size,
      length: s.length,
      secondWave: s.second ? { size: s.size2, shift: s.shift, opposite: s.opposite } : false,
      playing: s.playing,
      time: two(s.t),
      topsHaveGone: two(crest(s) - s.length / 4),
      corkHasDrifted: 0,
      corkGoesUpAndDown: two(swing(s)),
    });
  }, [size, length, two, size2, shift, opposite, playing, playing ? 0 : t, latest, manifest.id, onStateChange]);

  const settled = () => onEmitEvent(manifest.id, "param_changed", { size: latest.current.size, length: latest.current.length, shift: latest.current.shift });

  return (
    <Card
      manifest={manifest}
      badge={badge}
      note={note}
      toolbar={
        <>
          <div className="preset-row">
            <button
              type="button"
              className="btn-primary-sm"
              onClick={() => {
                does(playing ? "pause" : "play");
                if (!playing) onEmitEvent(manifest.id, "played", {});
              }}
            >
              {playing ? "Pause" : "Play"}
            </button>
            <button type="button" className="btn-ghost-sm" disabled={t === 0} onClick={() => does("rewind")}>
              From the start
            </button>
          </div>
          <div className="preset-row" role="group" aria-label="Second wave">
            <Choice on={!two} onClick={() => does("second_wave", { on: false })}>
              One wave
            </Choice>
            <Choice on={two && !opposite} onClick={() => does("second_wave", { on: true, opposite: false })}>
              Two, side by side
            </Choice>
            <Choice on={two && opposite} onClick={() => does("second_wave", { on: true, opposite: true })}>
              Two, head on
            </Choice>
          </div>
        </>
      }
      controls={
        <>
          <Slider label="Size" says={`${size.toFixed(2)} m`} value={size} min={LIMITS.size[0]} max={LIMITS.size[1]} step={0.05} onChange={(v) => does("set_wave", { size: v })} onSettled={settled} />
          <Slider label="Length, top to top" says={`${length.toFixed(1)} m`} value={length} min={LIMITS.length[0]} max={LIMITS.length[1]} step={0.5} onChange={(v) => does("set_wave", { length: v })} onSettled={settled} />
          {two && (
            <Slider
              label="Second wave, how far behind"
              says={shift % 360 === 0 ? "in step" : shift === 180 ? "180°, dips on tops" : `${shift}°`}
              value={shift}
              min={0}
              max={360}
              step={15}
              onChange={(v) => does("second_wave", { shift: v })}
              onSettled={settled}
            />
          )}
          <div className="readout-grid three-col kit-readouts">
            <Readout label="The tops have gone">{(SPEED * t).toFixed(1)} m</Readout>
            <Readout label="The cork has gone along">0 m</Readout>
            <Readout label="It bobs up and down by" warm>
              {swing(state).toFixed(2)} m
            </Readout>
          </div>
          <p className="kit-foot">Simplified. On real water a cork goes round in a small circle, and drifts on only very slowly.</p>
        </>
      }
    >
      <Water s={state} />
    </Card>
  );
};

export default WaveLab;
